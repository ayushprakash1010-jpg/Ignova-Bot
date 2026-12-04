import { Injectable, OnApplicationBootstrap, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { SourceRepository } from '../infrastructure/source.repository';
import { SourceStatus, CrawlFrequency } from '@prisma/client';

@Injectable()
export class CrawlSchedulerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(CrawlSchedulerService.name);

  constructor(
    @InjectQueue('crawl-queue') private readonly crawlQueue: Queue,
    private readonly sourceRepository: SourceRepository,
    private readonly configService: ConfigService,
  ) {}

  async onApplicationBootstrap() {
    if (this.configService.get<string>('USE_EXTERNAL_CRON') === 'true') {
      this.logger.log(
        'USE_EXTERNAL_CRON=true — skipping BullMQ repeatable schedule sync on bootstrap to save Upstash Redis quota.',
      );
      return;
    }

    this.logger.log('Initializing crawl scheduler...');
    try {
      await this.syncAllSchedules();
    } catch (err: any) {
      this.logger.error(
        `Failed to sync crawl schedules on bootstrap: ${err.message}`,
        err.stack,
      );
    }
  }

  /**
   * Queues all active sources once (invoked on-demand by InternalCronController).
   */
  async enqueueAllActiveSources(trigger = 'EXTERNAL_CRON'): Promise<number> {
    const { items: activeSources } = await this.sourceRepository.findAll({
      status: SourceStatus.ACTIVE,
      take: 200,
    });

    let count = 0;
    for (const source of activeSources) {
      if (source.crawlFrequency === CrawlFrequency.MANUAL) continue;
      // Skip the synthetic Hunter pseudo-source so it doesn't fetch a placeholder URL
      if (source.url.includes('news.google.com/ignova')) continue;

      await this.crawlQueue.add(
        'crawl',
        { sourceId: source.id, trigger },
        {
          jobId: `crawl:${trigger}:${source.id}:${Math.floor(Date.now() / 3600000)}`,
          removeOnComplete: 50,
          removeOnFail: 100,
        },
      );
      count++;
    }
    this.logger.log(`Enqueued ${count} active sources via ${trigger}`);
    return count;
  }

  async syncAllSchedules() {
    const repeatableJobs = await this.crawlQueue.getRepeatableJobs();
    for (const job of repeatableJobs) {
      await this.crawlQueue.removeRepeatableByKey(job.key);
    }

    const { items: activeSources } = await this.sourceRepository.findAll({
      status: SourceStatus.ACTIVE,
      take: 1000,
    });

    const activeSourceIds = new Set(activeSources.map((s) => s.id));
    const [waitingJobs, delayedJobs] = await Promise.all([
      this.crawlQueue.getWaiting(),
      this.crawlQueue.getDelayed(),
    ]);

    const orphanedJobs = [...waitingJobs, ...delayedJobs].filter(
      (job) => job.data?.sourceId && !activeSourceIds.has(job.data.sourceId),
    );

    if (orphanedJobs.length > 0) {
      await Promise.all(orphanedJobs.map((job) => job.remove()));
    }

    let registered = 0;
    for (const source of activeSources) {
      if (source.crawlFrequency === CrawlFrequency.MANUAL) continue;
      await this.scheduleSource(source.id, source.crawlFrequency);
      registered++;
    }

    this.logger.log(`Registered ${registered} scheduled crawl jobs`);
  }

  async scheduleSource(sourceId: string, frequency: CrawlFrequency) {
    if (
      frequency === CrawlFrequency.MANUAL ||
      this.configService.get<string>('USE_EXTERNAL_CRON') === 'true'
    ) {
      return;
    }

    let cron = '0 0 * * *';
    switch (frequency) {
      case CrawlFrequency.HOURLY:
        cron = '0 * * * *';
        break;
      case CrawlFrequency.DAILY:
        cron = '0 0 * * *';
        break;
      case CrawlFrequency.WEEKLY:
        cron = '0 0 * * 0';
        break;
    }

    await this.crawlQueue.add(
      'crawl',
      { sourceId, trigger: 'SCHEDULED' },
      {
        repeat: { pattern: cron },
        jobId: `crawl:scheduled:${sourceId}`,
        removeOnComplete: 50,
        removeOnFail: 100,
      },
    );
  }

  async unscheduleSource(sourceId: string) {
    if (this.configService.get<string>('USE_EXTERNAL_CRON') === 'true') return;

    const repeatableJobs = await this.crawlQueue.getRepeatableJobs();
    const jobsToRemove = repeatableJobs.filter(
      (job) => job.id === `crawl:scheduled:${sourceId}`,
    );

    for (const job of jobsToRemove) {
      await this.crawlQueue.removeRepeatableByKey(job.key);
    }
  }
}
