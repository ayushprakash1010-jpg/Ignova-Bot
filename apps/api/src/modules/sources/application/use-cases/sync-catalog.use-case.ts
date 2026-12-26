import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../infrastructure/database/prisma.service';
import { CrawlSchedulerService } from '../crawl-scheduler.service';
import { CatalogSyncResult, syncSourceCatalog } from '../sync-source-catalog';

@Injectable()
export class SyncCatalogUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crawlScheduler: CrawlSchedulerService,
  ) {}

  /** Updates the recommended sources, then reads the new ones straight away. */
  async execute(): Promise<CatalogSyncResult> {
    const result = await syncSourceCatalog(this.prisma);
    await this.crawlScheduler.syncAllSchedules();
    await this.crawlScheduler.enqueueMissedCrawls();
    return result;
  }
}
