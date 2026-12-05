import { Injectable, Logger } from '@nestjs/common';
import { OnEvent, EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { ContentRepository } from '../infrastructure/content.repository';
import { DomainEvents } from '@ignova/shared-types';
import { DraftWriterService, dominantTopic } from './draft-writer.service';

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

      const autoGenSetting = await this.prisma.systemSetting.findUnique({
        where: { key: 'feature.auto_generation' },
      });
      if (autoGenSetting && autoGenSetting.value === 'false') return;

      const publishers = [
        ...new Set(
          cluster.articles
            .map((a) => a.source?.name)
            .filter((name): name is string => !!name),
        ),
      ].slice(0, 3);

      const articleNotes = cluster.articles
        .slice(0, 6)
        .map(
          (a, i) =>
            `${i + 1}. ${a.title}${a.analysis?.summary ? `\n${a.analysis.summary}` : ''}`,
        )
        .join('\n\n');

      const written = await this.draftWriter.write({
        topicKey: dominantTopic(cluster.articles.map((a) => a.topic)),
        sourceKind: 'cluster',
        runType: 'cluster-generation',
        contextId: cluster.id,
        material: {
          title: cluster.theme || undefined,
          sourceName: publishers.join(', ') || undefined,
          summary: cluster.synthesisText,
          sourceText: articleNotes,
        },
      });

      if (written.variants.length === 0) return;

      const draft = await this.contentRepository.createDraftWithVersions({
        clusterId: cluster.id,
        brandVoiceId: written.brandVoiceId,
        targetPlatform: 'LINKEDIN',
        sourceType: 'CLUSTER',
        topicKey: written.topicKey,
        versions: written.variants,
        promptKey: written.promptKey,
        promptVersion: written.promptVersion,
        sourceText: written.factText,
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
