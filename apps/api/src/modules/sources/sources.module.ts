import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { SourcesController } from './presentation/sources.controller';
import { CreateSourceUseCase } from './application/use-cases/create-source.use-case';
import { UpdateSourceUseCase } from './application/use-cases/update-source.use-case';
import { DeleteSourceUseCase } from './application/use-cases/delete-source.use-case';
import { TriggerCrawlUseCase } from './application/use-cases/trigger-crawl.use-case';
import { SyncCatalogUseCase } from './application/use-cases/sync-catalog.use-case';
import { SourceRepository } from './infrastructure/source.repository';
import { SsrfGuardService } from '../../common/security/ssrf-guard.service';
import { CrawlSchedulerService } from './application/crawl-scheduler.service';
import { SourceQualityService } from './application/source-quality.service';
import { DiscoveryWorker } from './application/discovery.worker';
import { DeduplicationEngine } from './application/deduplication.engine';
import { ArticleExtractorService } from './application/article-extractor.service';
import { GoogleNewsService } from './application/google-news.service';
import { AdapterFactory } from './infrastructure/adapters/adapter.factory';
import { RssAdapter } from './infrastructure/adapters/rss.adapter';
import { WebAdapter } from './infrastructure/adapters/web.adapter';
import { SitemapAdapter } from './infrastructure/adapters/sitemap.adapter';
import { LlmModule } from '../llm/llm.module';
import { QUEUES } from '../../infrastructure/queue/queue.constants';
import { AiNewsHunterCron } from './application/ai-news-hunter.cron';

@Module({
  imports: [
    BullModule.registerQueue({ name: QUEUES.CRAWL }, { name: QUEUES.ANALYSIS }),
    LlmModule,
  ],
  controllers: [SourcesController],
  providers: [
    CreateSourceUseCase,
    UpdateSourceUseCase,
    DeleteSourceUseCase,
    TriggerCrawlUseCase,
    SyncCatalogUseCase,
    SourceRepository,
    SsrfGuardService,
    CrawlSchedulerService,
    SourceQualityService,
    DiscoveryWorker,
    DeduplicationEngine,
    ArticleExtractorService,
    GoogleNewsService,
    AdapterFactory,
    RssAdapter,
    WebAdapter,
    SitemapAdapter,
    AiNewsHunterCron,
  ],
  exports: [
    SourceRepository,
    AiNewsHunterCron,
    CrawlSchedulerService,
    ArticleExtractorService,
    GoogleNewsService,
  ],
})
export class SourcesModule {}
