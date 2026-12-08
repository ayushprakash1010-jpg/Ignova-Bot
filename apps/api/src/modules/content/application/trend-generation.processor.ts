import { Injectable, Logger } from '@nestjs/common';
import { OnEvent, EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { ContentRepository } from '../infrastructure/content.repository';
import { DomainEvents } from '@ignova/shared-types';
import { DraftWriterService, dominantTopic } from './draft-writer.service';
import { startOfIstDay } from './content-generation.processor';

@Injectable()
export class TrendGenerationProcessor {
  private readonly logger = new Logger(TrendGenerationProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly contentRepository: ContentRepository,
    private readonly draftWriter: DraftWriterService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  @OnEvent(DomainEvents.TREND_DETECTED, { async: true })
  async handleTrendDetected(payload: { trendId: string }) {
    this.logger.log(
      `Received TREND_DETECTED for generation: ${payload.trendId}`,
    );

    try {
      const trend = await this.prisma.trend.findUnique({
        where: { id: payload.trendId },
        include: {
          trendArticles: {
            include: {
              article: { include: { analysis: true, source: true } },
            },
            orderBy: { relevance: 'desc' },
            take: 5,
          },
        },
      });

      if (!trend) return;

      // Auto-drafting from raw entity/location trends produces noisy drafts
      // ("delhi", "india", "MANUFACTURING_IN_INDIA"). Keep Macro Trends in UI
      // while gating auto-drafting behind feature.trend_auto_generation.
      const [autoGenSetting, trendGenSetting] = await Promise.all([
        this.prisma.systemSetting.findUnique({
          where: { key: 'feature.auto_generation' },
        }),
        this.prisma.systemSetting.findUnique({
          where: { key: 'feature.trend_auto_generation' },
        }),
      ]);
      if (autoGenSetting && autoGenSetting.value === 'false') return;
      if (!trendGenSetting || trendGenSetting.value !== 'true') {
        this.logger.log(
          `Trend auto-drafting disabled; keeping trend "${trend.name}" in Macro Trends view only.`,
        );
        return;
      }
      if (trend.type !== 'TECHNOLOGY') {
        this.logger.log(
          `Skipping auto-draft for ${trend.type} trend "${trend.name}" (only TECHNOLOGY trends auto-draft).`,
        );
        return;
      }

      const todaysTrendDrafts = await this.prisma.contentDraft.count({
        where: {
          sourceType: 'TREND',
          createdAt: { gte: startOfIstDay() },
          status: { notIn: ['REJECTED', 'ARCHIVED'] },
        },
      });
      if (todaysTrendDrafts >= 1) return;

      const articles = trend.trendArticles.map((ta) => ta.article);
      const publishers = [
        ...new Set(
          articles
            .map((a) => a.source?.name)
            .filter((name): name is string => !!name),
        ),
      ].slice(0, 3);

      const signals = articles
        .map(
          (a, i) =>
            `${i + 1}. ${a.title}${a.analysis?.summary ? `\n${a.analysis.summary}` : ''}`,
        )
        .join('\n\n');

      const written = await this.draftWriter.write({
        topicKey: dominantTopic(articles.map((a) => a.topic)),
        sourceKind: 'trend',
        runType: 'trend-generation',
        contextId: trend.id,
        material: {
          title: `${trend.name} (${trend.type.toLowerCase()} trend)`,
          sourceName: publishers.join(', ') || undefined,
          sourceText: signals,
        },
      });

      if (written.variants.length === 0) return;

      const draft = await this.contentRepository.createDraftWithVersions({
        trendId: trend.id,
        brandVoiceId: written.brandVoiceId,
        targetPlatform: 'LINKEDIN',
        sourceType: 'TREND',
        topicKey: written.topicKey,
        versions: written.variants,
        promptKey: written.promptKey,
        promptVersion: written.promptVersion,
        sourceText: written.factText,
      });

      this.logger.log(
        `Generated ${written.variants.length} draft variants for trend ${trend.id}`,
      );
      this.eventEmitter.emit('draft.generated', { draftId: draft.id });
    } catch (error: any) {
      this.logger.error(
        `Failed to generate content for trend ${payload.trendId}: ${error.message}`,
        error.stack,
      );
    }
  }
}
