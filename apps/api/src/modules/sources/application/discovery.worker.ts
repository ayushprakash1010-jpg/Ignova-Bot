import { Processor, WorkerHost } from '@nestjs/bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { Logger } from '@nestjs/common';
import { SourceRepository } from '../infrastructure/source.repository';
import { AdapterFactory } from '../infrastructure/adapters/adapter.factory';
import { DeduplicationEngine } from './deduplication.engine';
import { ArticleExtractorService } from './article-extractor.service';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { QUEUES } from '../../../infrastructure/queue/queue.constants';

const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_ARTICLE_AGE_DAYS = 21;
const NON_ARTICLE_URL_PATTERN =
  /\/(videoshow|photogallery|web-stories|podcast|podcasts|live-blog)\//i;

export function isNonArticleUrl(url: string): boolean {
  return NON_ARTICLE_URL_PATTERN.test(url || '');
}

export function isArticleTooOld(
  publishedAt?: Date | null,
  now = new Date(),
  maxAgeDays = MAX_ARTICLE_AGE_DAYS,
): boolean {
  if (!publishedAt || Number.isNaN(publishedAt.getTime())) return false;
  return now.getTime() - publishedAt.getTime() > maxAgeDays * DAY_MS;
}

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

    const adapter = this.adapterFactory.getAdapter(source.type);
    const startTime = Date.now();
    let articlesFound = 0;
    let articlesNew = 0;
    let articlesDedup = 0;
    let errors = 0;

    try {
      const fetchedArticles = await adapter.fetch(source);
      articlesFound = fetchedArticles.length;

      // Drop video/gallery stubs and multi-year archive items before capping the batch
      const freshCandidates = fetchedArticles
        .filter(
          (article) =>
            !isNonArticleUrl(article.url) &&
            !isArticleTooOld(article.publishedAt),
        )
        .slice(0, 15);

      for (const article of freshCandidates) {
        try {
          const hash = this.deduplicationEngine.generateHash(
            article.url,
            article.title,
            article.rawText,
          );
          if (await this.deduplicationEngine.isDuplicate(hash)) {
            articlesDedup++;
            continue;
          }

          if (
            await this.deduplicationEngine.isSyntacticDuplicate(article.title)
          ) {
            articlesDedup++;
            continue;
          }

          // Upgrade RSS snippet to full readable text + canonical URL + validated image
          let resolvedUrl = article.url;
          let rawText = article.rawText || article.title;
          let validatedBg = article.imageUrl || null;
          let author = article.author;

          if (
            !rawText ||
            rawText.length < 450 ||
            !validatedBg ||
            article.url.includes('news.google.com')
          ) {
            const extracted = await this.extractor.extractFromUrl(article.url);
            if (extracted.resolvedUrl) {
              resolvedUrl = extracted.resolvedUrl;
            }
            if (
              extracted.fullText &&
              extracted.fullText.length > rawText.length
            ) {
              rawText = extracted.fullText;
            }
            if (!validatedBg && extracted.imageUrl) {
              validatedBg = extracted.imageUrl;
            }
            if (!author && extracted.author) {
              author = extracted.author;
            }
          }

          const canonicalHash = this.deduplicationEngine.generateHash(
            resolvedUrl,
            article.title,
          );
          if (
            canonicalHash !== hash &&
            (await this.deduplicationEngine.isDuplicate(canonicalHash))
          ) {
            articlesDedup++;
            continue;
          }

          const baseUrl =
            process.env.FRONTEND_URL || 'https://ignova-bot.vercel.app';
          const imageUrl = validatedBg
            ? `${baseUrl}/api/og?bg=${encodeURIComponent(validatedBg)}&title=${encodeURIComponent(article.title)}&source=${encodeURIComponent(source.name)}`
            : `${baseUrl}/api/og?title=${encodeURIComponent(article.title)}&source=${encodeURIComponent(source.name)}`;

          const sourceTags = Array.isArray((source as any).tags)
            ? ((source as any).tags as string[])
            : [];
          const defaultTopic =
            sourceTags.length === 1 ? (sourceTags[0] as any) : undefined;

          const savedArticle = await this.prisma.article.create({
            data: {
              sourceId: source.id,
              externalUrl: resolvedUrl,
              title: article.title,
              author,
              publishedAt: article.publishedAt,
              rawText,
              contentHash: canonicalHash,
              wordCount: rawText ? rawText.split(/\s+/).length : 0,
              imageUrl,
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
        durationMs: Date.now() - startTime,
        trigger: trigger || 'SCHEDULED',
      });

      if (articlesNew > 0) {
        await this.sourceRepository.incrementArticleCount(
          sourceId,
          articlesNew,
        );
      }

      await this.prisma.source.update({
        where: { id: sourceId },
        data: { lastCrawledAt: new Date() },
      });
    } catch (e: any) {
      this.logger.error(
        `Fatal error crawling source ${sourceId}: ${e.message}`,
      );

      await this.sourceRepository.recordCrawlHistory({
        sourceId,
        articlesFound: 0,
        articlesNew: 0,
        articlesDedup: 0,
        errors: 1,
        durationMs: Date.now() - startTime,
        trigger: trigger || 'SCHEDULED',
      });

      await this.prisma.source.update({
        where: { id: sourceId },
        data: {
          errorCount: { increment: 1 },
          lastError: e.message,
        },
      });

      throw e;
    }
  }
}
