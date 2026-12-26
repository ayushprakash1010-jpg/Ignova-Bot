import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { StoryClusterRepository } from '../infrastructure/story-cluster.repository';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { ObservabilityService } from '../../observability/observability.service';
import { LlmService } from '../../llm/llm.service';
import { DomainEvents } from '@ignova/shared-types';
import { z } from 'zod';
import { usesExternalCron } from '../../../common/utils/runtime-mode';
import { JobRunService } from '../../job-runs/application/job-run.service';

const clusterSynthesisSchema = z.object({
  theme: z
    .string()
    .describe('A crisp executive theme for this industrial story cluster'),
  synthesisText: z
    .string()
    .describe(
      'Comprehensive synthesis across all clustered articles highlighting shared operational, capex, IIoT, or leadership themes',
    ),
});

@Injectable()
export class ClusterFinalizationCron {
  private readonly logger = new Logger(ClusterFinalizationCron.name);

  constructor(
    private readonly repository: StoryClusterRepository,
    private readonly prisma: PrismaService,
    private readonly observability: ObservabilityService,
    private readonly llm: LlmService,
    private readonly eventEmitter: EventEmitter2,
    private readonly configService: ConfigService,
    private readonly jobRuns: JobRunService,
  ) {}

  @Cron(CronExpression.EVERY_30_MINUTES)
  async scheduledFinalize() {
    if (usesExternalCron(this.configService)) return;
    await this.jobRuns.run(
      'clusters',
      'SCHEDULED',
      () => this.finalizeClusters(),
      {
        isIdle: ({ finalized }) => finalized === 0,
      },
    );
  }

  async finalizeClusters(): Promise<{ finalized: number; errors: string[] }> {
    this.logger.log('Running cluster finalization job...');

    const [windowSetting, minArticlesSetting] = await Promise.all([
      this.prisma.systemSetting.findUnique({
        where: { key: 'config.cluster_window_hours' },
      }),
      this.prisma.systemSetting.findUnique({
        where: { key: 'config.min_cluster_articles' },
      }),
    ]);
    const windowHours = windowSetting ? parseInt(windowSetting.value, 10) : 24;
    const minClusterArticles = minArticlesSetting
      ? parseInt(minArticlesSetting.value, 10)
      : 3;

    const formingClusters =
      await this.repository.findFormingClustersReadyToFinalize(windowHours);

    let finalized = 0;
    const errors: string[] = [];
    for (const cluster of formingClusters) {
      try {
        const relevantArticles = cluster.articles.filter(
          (a: any) =>
            a.status !== 'SKIPPED' && a.status !== 'SEMANTIC_DUPLICATE',
        );
        const maxImpact = relevantArticles.reduce(
          (max: number, a: any) => Math.max(max, a.analysis?.impactScore ?? 0),
          0,
        );
        if (relevantArticles.length < minClusterArticles || maxImpact < 7.8) {
          await this.prisma.storyCluster.update({
            where: { id: cluster.id },
            data: { status: 'PROCESSED' },
          });
          continue;
        }

        const summaries = relevantArticles
          .map(
            (a: any, i: number) =>
              `Article ${i + 1} (${a.title}): ${a.analysis?.summary || ''}`,
          )
          .join('\n\n');

        const prompt = `Synthesize the following related Indian manufacturing, Industry 4.0, IIoT, or leadership articles into a cohesive strategic narrative for Plant Heads and CXOs.\n\n${summaries}`;

        const result = await this.observability.trackRun(
          {
            runType: 'cluster-synthesis',
            model: process.env.GEMINI_MODEL_FAST || 'gemini-3.5-flash-lite',
            contextId: cluster.id,
          },
          () =>
            this.llm.generateStructured(prompt, clusterSynthesisSchema, {
              task: 'fast',
            }),
        );

        await this.repository.finalizeCluster(
          cluster.id,
          result.theme,
          result.synthesisText,
        );

        this.logger.log(`Finalized cluster ${cluster.id}: ${result.theme}`);
        this.eventEmitter.emit(DomainEvents.CLUSTER_FINALIZED, {
          clusterId: cluster.id,
        });
        finalized++;
      } catch (err: any) {
        this.logger.error(
          `Failed to finalize cluster ${cluster.id}: ${err.message}`,
          err.stack,
        );
        errors.push(err.message);
      }
    }

    return { finalized, errors };
  }
}
