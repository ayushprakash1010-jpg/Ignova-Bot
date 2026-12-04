import { Injectable, Logger } from '@nestjs/common';
import { OnEvent, EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { PromptService } from '../../prompts/infrastructure/prompt.service';
import { ObservabilityService } from '../../observability/observability.service';
import { LlmService } from '../../llm/llm.service';
import { BrandVoiceService } from '../../brand-intelligence/application/brand-voice.service';
import { ContentRepository } from '../infrastructure/content.repository';
import { DomainEvents } from '@ignova/shared-types';
import { z } from 'zod';

const draftVariantSchema = z.object({
  archetype: z
    .enum(['Executive Brief', 'Framework & Playbook', 'Shopfloor Contrarian'])
    .describe(
      'Archetype: "Executive Brief", "Framework & Playbook", or "Shopfloor Contrarian"',
    ),
  content: z
    .string()
    .describe('Complete, mobile-scannable LinkedIn post ready to publish'),
});

const draftsSchema = z.object({
  variants: z
    .array(draftVariantSchema)
    .describe('Exactly 3 distinct LinkedIn drafts'),
});

@Injectable()
export class TrendGenerationProcessor {
  private readonly logger = new Logger(TrendGenerationProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly promptService: PromptService,
    private readonly observability: ObservabilityService,
    private readonly llm: LlmService,
    private readonly brandVoiceService: BrandVoiceService,
    private readonly contentRepository: ContentRepository,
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
            include: { article: { include: { analysis: true } } },
            orderBy: { relevance: 'desc' },
            take: 5,
          },
        },
      });

      if (!trend) return;

      const autoGenSetting = await this.prisma.systemSetting.findUnique({
        where: { key: 'feature.auto_generation' },
      });
      if (autoGenSetting && autoGenSetting.value === 'false') return;

      const promptKey = 'writer-industry-news';
      const promptVersion = this.promptService.getActive(promptKey);
      const defaultBrandVoice = await this.brandVoiceService.getDefault();
      const brandVoiceSection =
        this.brandVoiceService.buildPromptSection(defaultBrandVoice);

      let summary = `MACRO INDUSTRIAL TREND DETECTED: ${trend.name} (${trend.type})\n\nTop supporting signals:\n`;
      trend.trendArticles.forEach((ta: any, idx: number) => {
        summary += `${idx + 1}. ${ta.article.title} — ${ta.article.analysis?.summary || ''}\n`;
      });

      const renderedPrompt = this.promptService.render(promptVersion, {
        summary,
        brandVoiceConfig: brandVoiceSection,
        feedbackContext:
          'Connect macro factory/technology shifts to shop-floor execution and leadership readiness.',
      });

      const result = await this.observability.trackRun(
        {
          runType: 'trend-generation',
          promptKey,
          promptVersion: promptVersion.version,
          model: process.env.GEMINI_MODEL_SMART || 'gemini-2.5-flash',
          contextId: trend.id,
        },
        () =>
          this.llm.generateStructured(renderedPrompt, draftsSchema, {
            task: 'writer',
            temperature: 0.45,
          }),
      );

      if (!result.variants || result.variants.length === 0) return;

      const firstTopic =
        trend.trendArticles.find((ta: any) => ta.article?.topic)?.article
          ?.topic ?? undefined;

      const draft = await this.contentRepository.createDraftWithVersions({
        trendId: trend.id,
        brandVoiceId: defaultBrandVoice?.id,
        targetPlatform: 'LINKEDIN',
        sourceType: 'TREND',
        topicKey: firstTopic,
        versions: result.variants,
        promptKey,
        promptVersion: promptVersion.version,
      });

      this.logger.log(
        `Generated ${result.variants.length} draft variants for trend ${trend.id}`,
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
