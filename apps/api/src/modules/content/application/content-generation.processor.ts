import { Injectable, Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { ContentRepository } from '../infrastructure/content.repository';
import { SettingsCacheService } from '../../../common/cache/settings-cache.service';
import { QUEUES } from '../../../infrastructure/queue/queue.constants';
import { DraftWriterService } from './draft-writer.service';

/**
 * The publisher a post should credit. Hunted articles all share the
 * "Ignova AI Hunter" source, so the hunter stores the publisher in `author`.
 */
export function publisherFor(article: {
  author?: string | null;
  externalUrl: string;
  source?: { name?: string | null } | null;
  isAiHunted: boolean;
}): string {
  let hostname: string | undefined;
  try {
    hostname = new URL(article.externalUrl).hostname.replace(/^www\./, '');
  } catch {
    hostname = undefined;
  }
  const name = article.isAiHunted ? article.author : article.source?.name;
  return name?.trim() || hostname || 'Industry Source';
}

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
    private readonly contentRepository: ContentRepository,
    private readonly draftWriter: DraftWriterService,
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
        article.source?.name === 'Ignova AI Hunter' ||
        article.source?.url?.includes('ignova-hunter');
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

      // A headline and a teaser are not enough to write from: the post
      // would be padded with guesses. Editors can still write one from the
      // article URL with Generate Custom.
      const minSourceChars = parseInt(
        await this.settingsCache.get('config.min_source_chars', '600'),
        10,
      );
      const sourceChars = (article.rawText || '').trim().length;
      if (sourceChars < minSourceChars) {
        this.logger.log(
          `Article ${article.id} has ${sourceChars} characters of text (minimum ${minSourceChars}); skipped.`,
        );
        await this.prisma.article.update({
          where: { id: article.id },
          data: { status: 'SKIPPED' },
        });
        return;
      }

      // The hunter/crawler topic wins; the analysis category is the fallback.
      const written = await this.draftWriter.write({
        topicKey: article.topic || article.analysis.eventCategory,
        sourceKind: 'news',
        runType: 'content-generation',
        contextId: article.id,
        material: {
          title: article.title,
          sourceName: publisherFor({ ...article, isAiHunted }),
          summary: article.analysis.summary,
          entities: article.analysis.entities,
          sourceText: article.rawText || '',
        },
      });

      if (written.variants.length === 0) {
        this.logger.warn(`No variants generated for article ${article.id}`);
        return;
      }

      const draft = await this.contentRepository.createDraftWithVersions({
        articleId: article.id,
        brandVoiceId: written.brandVoiceId,
        targetPlatform: 'LINKEDIN',
        sourceType: 'ARTICLE',
        topicKey: written.topicKey,
        versions: written.variants,
        promptKey: written.promptKey,
        promptVersion: written.promptVersion,
        sourceText: written.factText,
      });

      await this.prisma.article.update({
        where: { id: article.id },
        data: { status: 'CONTENT_GENERATED' },
      });

      this.logger.log(
        `Generated ${written.variants.length} ${written.topicKey} variants for article ${article.id}`,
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
