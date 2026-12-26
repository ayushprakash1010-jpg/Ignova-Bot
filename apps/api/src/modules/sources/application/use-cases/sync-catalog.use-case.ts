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

  /**
   * Updates the recommended sources, then reads the new ones and the ones with
   * a new address straight away instead of at the next scheduled crawl.
   */
  async execute(): Promise<CatalogSyncResult> {
    const { changes, movedIds } = await syncSourceCatalog(this.prisma);
    await this.crawlScheduler.syncAllSchedules();
    await this.crawlScheduler.enqueueMissedCrawls();
    await this.crawlScheduler.enqueueSources(movedIds, 'NEW_ADDRESS');
    return changes;
  }
}
