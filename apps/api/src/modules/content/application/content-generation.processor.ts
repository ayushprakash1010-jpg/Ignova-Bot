import { Injectable, Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { PromptService } from '../../prompts/infrastructure/prompt.service';
import { ObservabilityService } from '../../observability/observability.service';
import { LlmService } from '../../llm/llm.service';
import { BrandVoiceService } from '../../brand-intelligence/application/brand-voice.service';
import { FeedbackService } from '../../feedback/application/feedback.service';
import { ContentRepository } from '../infrastructure/content.repository';
import { DraftQualityService } from './draft-quality.service';
import { SettingsCacheService } from '../../../common/cache/settings-cache.service';
import { QUEUES } from '../../../infrastructure/queue/queue.constants';
import { ArticleTopic } from '@prisma/client';
import { z } from 'zod';

const draftVariantSchema = z.object({
  archetype: z
    .enum(['Executive Brief', 'Framework & Playbook', 'Shopfloor Contrarian'])
    .describe(
      'Archetype name: "Executive Brief", "Framework & Playbook", or "Shopfloor Contrarian"',
    ),
  content: z
    .string()
    .describe('Complete, mobile-scannable LinkedIn post ready to publish'),
});

const draftsSchema = z.object({
  variants: z
    .array(draftVariantSchema)
    .describe(
      'Exactly 3 distinct LinkedIn drafts: Executive Brief, Framework & Playbook, Shopfloor Contrarian',
    ),
});

@Injectable()
@Processor(QUEUES.GENERATION, {
  concurrency: 1,
  drainDelay: 30,
  stalledInterval: 300000,
  maxStalledCount: 1,
})
export class ContentGenerationProcessor extends WorkerHost {
  private readonly logger = new Logger(ContentGenerationProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly promptService: PromptService,
    private readonly observability: ObservabilityService,
    private readonly llm: LlmService,
    private readonly brandVoiceService: BrandVoiceService,
    private readonly feedbackService: FeedbackService,
    private readonly contentRepository: ContentRepository,
    private readonly qualityService: DraftQualityService,
    private readonly eventEmitter: EventEmitter2,
    private readonly settingsCache: SettingsCacheService,
  ) {
    super();
  }

  async process(job: Job<{ articleId: string }>): Promise<void> {
    const { articleId } = job.data;
    this.logger.log(`Evaluating article ${articleId} for draft generation`);

    try {
      const article = await this.prisma.article.findUnique({
        where: { id: articleId },
        include: { analysis: true, source: true },
      });

      if (!article || !article.analysis) return;
      if (
        article.status === 'SEMANTIC_DUPLICATE' ||
        article.status === 'SKIPPED'
      ) {
        this.logger.log(
          `Skipping generation for ${article.status} article ${article.id}`,
        );
        return;
      }

      const threshold = parseFloat(
        await this.settingsCache.get('config.analysis_threshold', '7.5'),
      );
      const isAiHunted =
        (article as any).source?.name === 'Ignova AI Hunter' ||
        (article as any).source?.url?.includes('ignova-hunter');
      const hunterThreshold = parseFloat(
        await this.settingsCache.get('config.hunter_threshold', '6.8'),
      );
      const effectiveThreshold = isAiHunted ? hunterThreshold : threshold;

      if (article.analysis.impactScore < effectiveThreshold) {
        this.logger.log(
          `Article ${article.id} impact (${article.analysis.impactScore}) below threshold (${effectiveThreshold}).`,
        );
        return;
      }

      const autoGenEnabled = await this.settingsCache.get(
        'feature.auto_generation',
        'true',
      );
      if (autoGenEnabled === 'false') {
        this.logger.log('Auto generation feature flag is disabled.');
        return;
      }

      // Route to domain-specific Ignova prompt key
      const category = (
        article.topic ||
        article.analysis.eventCategory ||
        ''
      ).toUpperCase();
      let promptKey = 'writer-industry-news';
      if (category === 'MANUFACTURING_IN_INDIA') {
        promptKey = 'writer-expansion';
      } else if (category === 'BUILDING_LEADERS') {
        promptKey = 'writer-hiring';
      } else if (
        category === 'LEAN_MANUFACTURING' ||
        category === 'SIX_SIGMA'
      ) {
        promptKey = 'writer-research';
      }

      const promptVersion = this.promptService.getActive(promptKey);
      const defaultBrandVoice = await this.brandVoiceService.getDefault();
      const feedbackContext = await this.feedbackService.getFeedbackContext(
        'LINKEDIN',
        3,
      );
      const brandVoiceSection =
        this.brandVoiceService.buildPromptSection(defaultBrandVoice);
      const sourceName = (article as any).source?.name || 'Industry Source';

      const renderedPrompt = this.promptService.render(promptVersion, {
        title: article.title,
        summary: article.analysis.summary,
        category,
        entities: article.analysis.entities,
        impactScore: article.analysis.impactScore,
        rawText: (article.rawText || '').slice(0, 6000),
        sourceName,
        brandVoiceConfig: brandVoiceSection,
        feedbackContext,
      });

      const result = await this.observability.trackRun(
        {
          runType: 'content-generation',
          promptKey,
          promptVersion: promptVersion.version,
          model: process.env.GEMINI_MODEL_SMART || 'gemini-3.5-flash',
          contextId: article.id,
        },
        () =>
          this.llm.generateStructured(renderedPrompt, draftsSchema, {
            task: 'writer',
            temperature: 0.45,
          }),
      );

      if (!result.variants || result.variants.length === 0) {
        this.logger.warn(`No variants generated for article ${article.id}`);
        return;
      }

      // Automated Quality Gate: polish weak variants once if score < 70
      const polishedVariants = await Promise.all(
        result.variants.map(async (v) => {
          const check = this.qualityService.score(v.content);
          if (check.totalScore >= 70) return v;

          try {
            const fixPrompt = `Tighten this LinkedIn post for IGNOVA CONSULTING to fix these quality warnings: ${check.warnings.join('; ')}.
Keep all verified facts/numbers, ensure the first 210 characters hit hard, keep length 1,100-1,700 chars, and preserve short 1-2 line paragraphs. Output ONLY the improved post text.

DRAFT:
${v.content}`;
            const improved = await this.llm.generateText(fixPrompt, {
              task: 'writer',
              temperature: 0.35,
            });
            return improved?.trim().length > 200
              ? { ...v, content: improved.trim() }
              : v;
          } catch {
            return v;
          }
        }),
      );

      const topicKey = (article.topic || article.analysis.eventCategory) as
        ArticleTopic | undefined;

      const draft = await this.contentRepository.createDraftWithVersions({
        articleId: article.id,
        brandVoiceId: defaultBrandVoice?.id,
        targetPlatform: 'LINKEDIN',
        sourceType: 'ARTICLE',
        topicKey,
        versions: polishedVariants,
        promptKey,
        promptVersion: promptVersion.version,
      });

      await this.prisma.article.update({
        where: { id: article.id },
        data: { status: 'CONTENT_GENERATED' },
      });

      this.logger.log(
        `Generated ${polishedVariants.length} scored Ignova variants for article ${article.id}`,
      );
      this.eventEmitter.emit('draft.generated', { draftId: draft.id });
    } catch (error: any) {
      this.logger.error(
        `Failed to generate content for article ${articleId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }
}
