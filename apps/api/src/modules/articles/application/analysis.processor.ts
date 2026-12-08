import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { PromptService } from '../../prompts/infrastructure/prompt.service';
import { ObservabilityService } from '../../observability/observability.service';
import { LlmService } from '../../llm/llm.service';
import { DomainEvents, IGNOVA_TOPIC_KEYS } from '@ignova/shared-types';
import { sanitizeForPrompt } from '../../../common/utils/prompt-sanitizer';
import { QUEUES } from '../../../infrastructure/queue/queue.constants';
import { ArticleTopic } from '@prisma/client';
import { z } from 'zod';

const analysisSchema = z.object({
  summary: z
    .string()
    .describe(
      'Rich 2-3 paragraph breakdown covering core industrial announcement/case, operational metrics, and shop-floor-to-boardroom implications.',
    ),
  sentiment: z
    .enum(['POSITIVE', 'NEGATIVE', 'NEUTRAL'])
    .describe('Overall sentiment'),
  isRelevantToIgnova: z
    .boolean()
    .describe(
      'True ONLY if genuinely about manufacturing plants, industrial operations, factory capex, supply-chain localization, Industry 4.0, IIoT/SCADA/OEE, Lean, Six Sigma, or shop-floor/manufacturing leadership. False for banking/RBI rates, MBA/college admissions, consumer retail/FMCG marketing, airlines, Big Tech software layoffs, vet/pet clinics, or non-industrial business news.',
    ),
  offTopicReason: z
    .string()
    .optional()
    .describe(
      'Brief reason if isRelevantToIgnova is false; leave empty if true',
    ),
  eventCategory: z
    .enum([
      'MANUFACTURING_IN_INDIA',
      'INDUSTRY_4_0',
      'BUILDING_LEADERS',
      'LEAN_MANUFACTURING',
      'SIX_SIGMA',
      'IOT_IMPLEMENTATION',
    ])
    .describe('Best matching Ignova pillar'),
  entities: z.object({
    companies: z.array(z.string()),
    locations: z.array(z.string()),
    technologies: z.array(z.string()),
    metrics: z.array(z.string()).optional(),
  }),
  impactScore: z
    .number()
    .min(1)
    .max(10)
    .describe('Operational & leadership relevance score from 1 to 10'),
  headline: z
    .object({
      h1: z.string().describe('Short 1-3 word punchy subject'),
      h2: z.string().describe('Short 2-5 word operational outcome'),
    })
    .optional(),
  infographic: z
    .object({
      categoryTag: z.string(),
      headlinePart1: z.string(),
      headlinePart2: z.string(),
      subtitle: z.string(),
      stat1: z.object({
        label: z.string(),
        value: z.string(),
        note: z.string(),
      }),
      stat2: z.object({
        label: z.string(),
        value: z.string(),
        note: z.string(),
      }),
      shiftTitle: z.string(),
      pillars: z.array(
        z.object({
          title: z.string(),
          subtitle: z.string().optional(),
        }),
      ),
      quoteTakeaway: z.string(),
      impactItems: z.array(
        z.object({
          title: z.string(),
          desc: z.string(),
        }),
      ),
      ctaTitle: z.string(),
      ctaQuestion: z.string(),
    })
    .optional(),
});

@Injectable()
@Processor(QUEUES.ANALYSIS, {
  concurrency: 1,
  drainDelay: 30,
  stalledInterval: 300000,
  maxStalledCount: 1,
})
export class AnalysisProcessor extends WorkerHost {
  private readonly logger = new Logger(AnalysisProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly promptService: PromptService,
    private readonly observability: ObservabilityService,
    private readonly llm: LlmService,
    private readonly eventEmitter: EventEmitter2,
    @InjectQueue(QUEUES.EMBEDDING) private readonly embeddingQueue: Queue,
  ) {
    super();
  }

  async process(job: Job<{ articleId: string }>): Promise<void> {
    const { articleId } = job.data;
    this.logger.log(`Processing analysis job for article ${articleId}`);

    try {
      const article = await this.prisma.article.findUnique({
        where: { id: articleId },
        include: { source: true },
      });

      if (!article || !article.rawText) {
        this.logger.warn(`Article ${articleId} not found or has no rawText`);
        return;
      }

      const maxChars = 3500 * 4;
      const safeTitle = sanitizeForPrompt(article.title, 500);
      const safeText = sanitizeForPrompt(article.rawText, maxChars);

      const promptVersion = this.promptService.getActive('article-analysis');
      const renderedPrompt = this.promptService.render(promptVersion, {
        title: safeTitle,
        articleText: safeText,
        trustScore: article.source.trustScore,
        taxonomy: IGNOVA_TOPIC_KEYS.join(', '),
      });

      const analysisResult = await this.observability.trackRun(
        {
          runType: 'article-analysis',
          promptKey: 'article-analysis',
          promptVersion: promptVersion.version,
          model: process.env.GEMINI_MODEL_FAST || 'gemini-3.5-flash-lite',
          contextId: article.id,
        },
        () =>
          this.llm.generateStructured(renderedPrompt, analysisSchema, {
            task: 'fast',
            temperature: 0.2,
          }),
      );

      const isRelevant = analysisResult.isRelevantToIgnova !== false;
      const storedImpactScore = isRelevant
        ? analysisResult.impactScore
        : Math.min(analysisResult.impactScore, 3.5);

      await this.prisma.articleAnalysis.upsert({
        where: { articleId: article.id },
        update: {
          summary: analysisResult.summary,
          sentiment: analysisResult.sentiment,
          eventCategory: analysisResult.eventCategory,
          entities: analysisResult.entities as any,
          infographicJson: (analysisResult.infographic as any) ?? undefined,
          impactScore: storedImpactScore,
          promptKey: 'article-analysis',
          promptVersion: promptVersion.version,
          reanalysisCount: { increment: 1 },
        },
        create: {
          articleId: article.id,
          summary: analysisResult.summary,
          sentiment: analysisResult.sentiment,
          eventCategory: analysisResult.eventCategory,
          entities: analysisResult.entities as any,
          infographicJson: (analysisResult.infographic as any) ?? undefined,
          impactScore: storedImpactScore,
          promptKey: 'article-analysis',
          promptVersion: promptVersion.version,
        },
      });

      if (!isRelevant) {
        await this.prisma.article.update({
          where: { id: article.id },
          data: { status: 'SKIPPED', topic: null },
        });
        this.logger.log(
          `Article ${article.id} marked off-topic (${analysisResult.offTopicReason || 'not aligned with Ignova pillars'}); skipped before embedding.`,
        );
        return;
      }

      const updateData: any = { status: 'ANALYZED' };
      if (
        analysisResult.eventCategory &&
        (IGNOVA_TOPIC_KEYS as string[]).includes(analysisResult.eventCategory)
      ) {
        updateData.topic = analysisResult.eventCategory as ArticleTopic;
      }

      if (
        analysisResult.headline?.h1 &&
        analysisResult.headline?.h2 &&
        article.imageUrl &&
        article.imageUrl.includes('/api/og')
      ) {
        try {
          const ogUrl = new URL(article.imageUrl);
          ogUrl.searchParams.set('h1', analysisResult.headline.h1);
          ogUrl.searchParams.set('h2', analysisResult.headline.h2);
          if (analysisResult.eventCategory) {
            ogUrl.searchParams.set('topic', analysisResult.eventCategory);
          }
          updateData.imageUrl = ogUrl.toString();
        } catch {}
      }

      await this.prisma.article.update({
        where: { id: article.id },
        data: updateData,
      });

      this.eventEmitter.emit(DomainEvents.ARTICLE_ANALYZED, {
        articleId: article.id,
        sourceId: article.sourceId,
      });

      // Strict sequential BullMQ handoff: Analysis -> Embedding/Semantic Dedup -> Generation
      await this.embeddingQueue.add('embed-article', {
        articleId: article.id,
        sourceId: article.sourceId,
      });

      this.logger.log(
        `Analysis completed and queued for embedding: ${article.id}`,
      );
    } catch (error: any) {
      this.logger.error(
        `Failed to analyze article ${articleId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }
}
