import { Processor, WorkerHost } from '@nestjs/bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { Logger } from '@nestjs/common';
import { SourceRepository } from '../infrastructure/source.repository';
import { AdapterFactory } from '../infrastructure/adapters/adapter.factory';
import { DeduplicationEngine } from './deduplication.engine';
import {
  ArticleExtractorService,
  isGoogleNewsUrl,
} from './article-extractor.service';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { QUEUES } from '../../../infrastructure/queue/queue.constants';
import { buildCoverUrl, webBaseUrl } from '../../../common/utils/cover-url';
import { storyWindowDays } from '../domain/news-search';
import { resolvePublisher, stripPublisherSuffix } from '../domain/publisher';
import { isBlockedPublisher, isWorthReading } from '../domain/story-filter';

/** Feeds often carry a teaser only; below this, the full page is read instead. */
const FULL_TEXT_MIN_CHARS = 1500;
/** Most stories taken from one feed per crawl. */
const MAX_STORIES_PER_CRAWL = 15;

@Processor(QUEUES.CRAWL, {
  concurrency: 1,
  drainDelay: 30,
  stalledInterval: 300000,
  maxStalledCount: 1,
})
export class DiscoveryWorker extends WorkerHost {
  private readonly logger = new Logger(DiscoveryWorker.name);

  constructor(
    private readonly sourceRepository: SourceRepository,
    private readonly adapterFactory: AdapterFactory,
    private readonly deduplicationEngine: DeduplicationEngine,
    private readonly extractor: ArticleExtractorService,
    @InjectQueue(QUEUES.ANALYSIS) private readonly analysisQueue: Queue,
    private readonly prisma: PrismaService,
  ) {
    super();
  }

  async process(job: Job): Promise<any> {
    const { sourceId, trigger } = job.data;

    this.logger.log(`Starting discovery for source ${sourceId} via ${trigger}`);

    const source = await this.sourceRepository.findById(sourceId);
    if (!source || source.status !== 'ACTIVE') {
      this.logger.warn(
        `Source ${sourceId} is not active or missing, aborting crawl.`,
      );
      return;
    }

    const startedAt = new Date();
    let articlesFound = 0;
    let articlesNew = 0;
    let articlesDedup = 0;
    let errors = 0;

    try {
      const adapter = this.adapterFactory.getAdapter(source.type);
      const fetchedArticles = await adapter.fetch(source);
      articlesFound = fetchedArticles.length;

      const maxAgeDays = storyWindowDays(source.tags);
      const freshCandidates = fetchedArticles
        .filter((article) => isWorthReading(article, maxAgeDays))
        .slice(0, MAX_STORIES_PER_CRAWL);

      for (const article of freshCandidates) {
        try {
          const title = stripPublisherSuffix(article.title, article.publisher);
          const hash = this.deduplicationEngine.generateHash(
            article.url,
            title,
            article.rawText,
          );
          if (
            (await this.deduplicationEngine.isDuplicate(hash)) ||
            (await this.deduplicationEngine.isKnownUrl(article.url)) ||
            (await this.deduplicationEngine.isSyntacticDuplicate(title))
          ) {
            articlesDedup++;
            continue;
          }

          // Upgrade an RSS teaser to the full readable text and the canonical URL
          let resolvedUrl = article.url;
          let rawText = article.rawText || title;
          let author = article.author;
          let siteName: string | undefined;

          if (
            rawText.length < FULL_TEXT_MIN_CHARS ||
            isGoogleNewsUrl(article.url)
          ) {
            const extracted = await this.extractor.extractFromUrl(article.url);
            resolvedUrl = extracted.resolvedUrl || article.url;
            siteName = extracted.siteName;
            author = author || extracted.author;
            if (
              extracted.fullText &&
              extracted.fullText.length > rawText.length
            ) {
              rawText = extracted.fullText;
            }
          }

          const canonicalHash = this.deduplicationEngine.generateHash(
            resolvedUrl,
            title,
          );
          if (
            (canonicalHash !== hash &&
              (await this.deduplicationEngine.isDuplicate(canonicalHash))) ||
            (resolvedUrl !== article.url &&
              (await this.deduplicationEngine.isKnownUrl(resolvedUrl)))
          ) {
            articlesDedup++;
            continue;
          }
          // A Google News link can turn out to lead to a blocked site.
          if (isBlockedPublisher(resolvedUrl)) continue;

          const defaultTopic =
            source.tags?.length === 1 ? (source.tags[0] as any) : undefined;

          const savedArticle = await this.prisma.article.create({
            data: {
              sourceId: source.id,
              externalUrl: resolvedUrl,
              title,
              author,
              publisher: resolvePublisher({
                url: resolvedUrl,
                feedPublisher: article.publisher,
                siteName,
              }),
              publishedAt: article.publishedAt,
              rawText,
              contentHash: canonicalHash,
              wordCount: rawText ? rawText.split(/\s+/).length : 0,
              imageUrl: buildCoverUrl(webBaseUrl(), {
                title,
                topic: defaultTopic,
              }),
              topic: defaultTopic,
            },
          });

          articlesNew++;

          await this.analysisQueue.add('analyze-article', {
            articleId: savedArticle.id,
          });
        } catch (articleError: any) {
          this.logger.error(
            `Failed to process article ${article.url}: ${articleError.message}`,
          );
          errors++;
        }
      }

      await this.sourceRepository.recordCrawlHistory({
        sourceId,
        articlesFound,
        articlesNew,
        articlesDedup,
        errors,
        startedAt,
        trigger: trigger || 'SCHEDULED',
      });

      if (articlesNew > 0) {
        await this.sourceRepository.incrementArticleCount(
          sourceId,
          articlesNew,
        );
      }

      // A good crawl clears the last failure, so the source stops showing as broken.
      await this.prisma.source.update({
        where: { id: sourceId },
        data: { lastCrawledAt: new Date(), errorCount: 0, lastError: null },
      });
    } catch (e: any) {
      this.logger.error(`Could not crawl ${source.name}: ${e.message}`);

      await this.sourceRepository.recordCrawlHistory({
        sourceId,
        articlesFound: 0,
        articlesNew: 0,
        articlesDedup: 0,
        errors: 1,
        startedAt,
        trigger: trigger || 'SCHEDULED',
      });

      // errorCount is the number of failed crawls in a row, so retries of one
      // crawl count once.
      const isLastAttempt = job.attemptsMade + 1 >= (job.opts?.attempts ?? 1);
      await this.prisma.source.update({
        where: { id: sourceId },
        data: {
          ...(isLastAttempt ? { errorCount: { increment: 1 } } : {}),
          lastError: e.message,
        },
      });

      throw e;
    }
  }
}
