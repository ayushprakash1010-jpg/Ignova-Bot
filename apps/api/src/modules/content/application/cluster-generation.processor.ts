import { Injectable, Logger } from '@nestjs/common';
import { OnEvent, EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { ContentRepository } from '../infrastructure/content.repository';
import { DomainEvents } from '@ignova/shared-types';
import { startOfIstDay } from '../../../common/utils/ist-time';
import { publishersToCredit } from '../../sources/domain/publisher';
import { dominantTopic } from '../domain/topics';
import { DraftWriterService } from './draft-writer.service';

@Injectable()
export class ClusterGenerationProcessor {
  private readonly logger = new Logger(ClusterGenerationProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly contentRepository: ContentRepository,
    private readonly draftWriter: DraftWriterService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  @OnEvent(DomainEvents.CLUSTER_FINALIZED, { async: true })
  async handleClusterFinalized(payload: { clusterId: string }) {
    this.logger.log(
      `Received CLUSTER_FINALIZED for generation: ${payload.clusterId}`,
    );

    try {
      const cluster = await this.prisma.storyCluster.findUnique({
        where: { id: payload.clusterId },
        include: { articles: { include: { analysis: true, source: true } } },
      });

      if (!cluster || !cluster.synthesisText) return;

      const [autoGenSetting, maxClusterSetting] = await Promise.all([
        this.prisma.systemSetting.findUnique({
          where: { key: 'feature.auto_generation' },
        }),
        this.prisma.systemSetting.findUnique({
          where: { key: 'config.max_daily_cluster_drafts' },
        }),
      ]);
      if (autoGenSetting && autoGenSetting.value === 'false') return;

      const maxDailyClusters = maxClusterSetting
        ? parseInt(maxClusterSetting.value, 10)
        : 2;
      if (maxDailyClusters > 0) {
        const todaysClusterCount = await this.prisma.contentDraft.count({
          where: {
            sourceType: 'CLUSTER',
            createdAt: { gte: startOfIstDay() },
            status: { notIn: ['REJECTED', 'ARCHIVED'] },
          },
        });
        if (todaysClusterCount >= maxDailyClusters) {
          this.logger.log(
            `Daily cluster draft cap (${maxDailyClusters}) reached; skipping cluster ${cluster.id}.`,
          );
          return;
        }
      }

      const relevantArticles = cluster.articles.filter(
        (a) => a.status !== 'SKIPPED' && a.status !== 'SEMANTIC_DUPLICATE',
      );
      if (relevantArticles.length < 2) return;

      const usedArticles = relevantArticles.slice(0, 6);
      const articleNotes = usedArticles
        .map(
          (a, i) =>
            `${i + 1}. ${a.title}${a.analysis?.summary ? `\n${a.analysis.summary}` : ''}`,
        )
        .join('\n\n');

      const written = await this.draftWriter.write({
        topicKey: dominantTopic(relevantArticles.map((a) => a.topic)),
        sourceKind: 'cluster',
        runType: 'cluster-generation',
        contextId: cluster.id,
        material: {
          title: cluster.theme || undefined,
          sourceName: publishersToCredit(usedArticles).join(', ') || undefined,
          summary: cluster.synthesisText,
          sourceText: articleNotes,
          originalText: usedArticles
            .map((a) => `${a.title}\n\n${a.rawText || ''}`)
            .join('\n\n'),
        },
      });

      if (written.variants.length === 0) {
        this.logger.warn(
          `No draft for cluster ${cluster.id}: ${written.skipReason ?? 'the writer returned no posts'}`,
        );
        return;
      }

      const draft = await this.contentRepository.createDraftWithVersions({
        clusterId: cluster.id,
        sourceType: 'CLUSTER',
        written,
      });

      this.logger.log(
        `Generated ${written.variants.length} draft variants for cluster ${cluster.id}`,
      );
      this.eventEmitter.emit('draft.generated', { draftId: draft.id });
    } catch (error: any) {
      this.logger.error(
        `Failed to generate content for cluster ${payload.clusterId}: ${error.message}`,
        error.stack,
      );
    }
  }
}
