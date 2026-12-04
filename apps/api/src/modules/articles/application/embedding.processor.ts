import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { QdrantService } from '../../qdrant/qdrant.service';
import { ObservabilityService } from '../../observability/observability.service';
import { LlmService } from '../../llm/llm.service';
import { SettingsCacheService } from '../../../common/cache/settings-cache.service';
import { DomainEvents } from '@ignova/shared-types';
import { QUEUES } from '../../../infrastructure/queue/queue.constants';

@Injectable()
@Processor(QUEUES.EMBEDDING, {
  concurrency: 1,
  drainDelay: 30,
  stalledInterval: 300000,
  maxStalledCount: 1,
})
export class EmbeddingProcessor extends WorkerHost {
  private readonly logger = new Logger(EmbeddingProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly qdrant: QdrantService,
    private readonly observability: ObservabilityService,
    private readonly llm: LlmService,
    private readonly settingsCache: SettingsCacheService,
    private readonly eventEmitter: EventEmitter2,
    @InjectQueue(QUEUES.GENERATION) private readonly generationQueue: Queue,
  ) {
    super();
  }

  async process(
    job: Job<{ articleId: string; sourceId?: string }>,
  ): Promise<void> {
    const { articleId, sourceId } = job.data;
    this.logger.log(`Processing embedding & semantic dedup for ${articleId}`);

    try {
      const article = await this.prisma.article.findUnique({
        where: { id: articleId },
        include: { analysis: true, source: true },
      });

      if (!article || !article.analysis) {
        this.logger.warn(`Article ${articleId} or analysis not found`);
        return;
      }

      const entities = (article.analysis.entities as any) || {};
      const companies = entities.companies || [];
      const locations = entities.locations || [];
      const technologies = entities.technologies || [];
      const textToEmbed = `${article.title} ${article.analysis.summary} ${companies.join(' ')} ${locations.join(' ')} ${technologies.join(' ')}`;

      const vector = await this.observability.trackRun(
        {
          runType: 'embedding',
          model: 'gemini-embedding-001',
          contextId: article.id,
        },
        () => this.llm.embed(textToEmbed),
      );

      const dedupSetting = await this.settingsCache.get(
        'feature.semantic_dedup',
        'true',
      );
      const dedupEnabled = dedupSetting !== 'false';
      let isDuplicate = false;

      if (dedupEnabled && this.qdrant.qdrantAvailable) {
        const threshold = 0.92;
        const searchResults = await this.qdrant.search(
          this.qdrant.articlesCollection,
          vector,
          1,
          {
            must_not: [{ key: 'articleId', match: { value: article.id } }],
          },
        );

        if (searchResults.length > 0 && searchResults[0].score > threshold) {
          isDuplicate = true;
          this.logger.warn(
            `Article ${article.id} is a semantic duplicate of ${searchResults[0].payload?.articleId} (score: ${searchResults[0].score})`,
          );
        }
      }

      if (isDuplicate) {
        await this.prisma.article.update({
          where: { id: article.id },
          data: { status: 'SEMANTIC_DUPLICATE' },
        });
        return;
      }

      await this.qdrant.upsertPoint(
        this.qdrant.articlesCollection,
        article.id,
        vector,
        {
          articleId: article.id,
          eventCategory: article.analysis.eventCategory,
          locations,
          companies,
          technologies,
          publishedAt: article.publishedAt
            ? article.publishedAt.toISOString()
            : null,
          sourceId: article.sourceId,
        },
      );

      this.eventEmitter.emit(DomainEvents.ARTICLE_EMBEDDED, {
        articleId: article.id,
        sourceId: sourceId || article.sourceId,
      });

      // Only unique articles enter ContentGeneration queue
      await this.generationQueue.add('generate-article-draft', {
        articleId: article.id,
      });

      this.logger.log(
        `Embedding stored & article ${article.id} queued for content generation`,
      );
    } catch (error: any) {
      this.logger.error(
        `Failed to embed article ${articleId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }
}
