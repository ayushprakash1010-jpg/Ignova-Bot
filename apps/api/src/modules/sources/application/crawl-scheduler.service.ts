import { Injectable, OnApplicationBootstrap, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { JobsOptions, Queue } from 'bullmq';
import { SourceRepository } from '../infrastructure/source.repository';
import { SourceEntity } from '../domain/source.entity';
import { SourceStatus, CrawlFrequency } from '@prisma/client';
import { QUEUES } from '../../../infrastructure/queue/queue.constants';
import { usesExternalCron } from '../../../common/utils/runtime-mode';
import { IST_TIME_ZONE, lastDueAt } from '../../../common/utils/ist-time';

export type CrawlTrigger =
  'SCHEDULED' | 'MANUAL' | 'EXTERNAL_CRON' | 'CATCH_UP' | 'NEW_ADDRESS';

const HOUR_MS = 60 * 60 * 1000;
const SCHEDULER_PREFIX = 'crawl-scheduled-';

/** Indian time: daily feeds are read before the 8:45 am news hunt. */
const CRAWL_PATTERNS: Record<
  Exclude<CrawlFrequency, 'MANUAL'>,
  { pattern: string; lastDue: (now: Date) => Date }
> = {
  HOURLY: {
    pattern: '0 * * * *',
    lastDue: (now) => new Date(now.getTime() - HOUR_MS),
  },
  DAILY: {
    pattern: '30 5 * * *',
    lastDue: (now) => lastDueAt({ hour: 5, minute: 30 }, now),
  },
  WEEKLY: {
    pattern: '30 5 * * 0',
    lastDue: (now) => lastDueAt({ hour: 5, minute: 30, weekday: 0 }, now),
  },
};

/** A feed that is down for a moment gets one more try, five minutes later. */
export const CRAWL_JOB_OPTIONS: JobsOptions = {
  attempts: 2,
  backoff: { type: 'fixed', delay: 5 * 60 * 1000 },
  removeOnComplete: 50,
  removeOnFail: 100,
};

/** BullMQ rejects most custom ids that contain a colon, so ids use dashes. */
export function crawlSchedulerId(sourceId: string): string {
  return `${SCHEDULER_PREFIX}${sourceId}`;
}

/** One id per source, trigger and hour, so a repeated trigger adds no second crawl. */
export function crawlJobId(
  trigger: CrawlTrigger,
  sourceId: string,
  now: Date = new Date(),
): string {
  return `crawl-${trigger}-${sourceId}-${Math.floor(now.getTime() / HOUR_MS)}`;
}

/** The news hunter's own source row has a placeholder URL and is never crawled. */
function isCrawlable(source: Pick<SourceEntity, 'crawlFrequency' | 'url'>) {
  return (
    source.crawlFrequency !== CrawlFrequency.MANUAL &&
    !source.url.includes('news.google.com/ignova')
  );
}

@Injectable()
export class CrawlSchedulerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(CrawlSchedulerService.name);

  constructor(
    @InjectQueue(QUEUES.CRAWL) private readonly crawlQueue: Queue,
    private readonly sourceRepository: SourceRepository,
    private readonly configService: ConfigService,
  ) {}

  async onApplicationBootstrap() {
    try {
      if (usesExternalCron(this.configService)) {
        // Schedules live in Redis, so ones left from internal mode would keep firing.
        const removed = await this.removeSchedules();
        this.logger.log(
          `USE_EXTERNAL_CRON=true: crawls wait for POST /internal/cron/crawl (removed ${removed} internal schedules).`,
        );
        return;
      }
      await this.syncAllSchedules();
      await this.enqueueMissedCrawls();
    } catch (err: any) {
      this.logger.error(
        `Failed to sync crawl schedules on bootstrap: ${err.message}`,
        err.stack,
      );
    }
  }

  /** Queues one crawl for every active source (external cron). */
  async enqueueAllActiveSources(
    trigger: CrawlTrigger = 'EXTERNAL_CRON',
  ): Promise<number> {
    const sources = await this.findCrawlableSources();
    await this.enqueueSources(
      sources.map(({ id }) => id),
      trigger,
    );
    return sources.length;
  }

  /** Queues one crawl for each of these sources. */
  async enqueueSources(ids: string[], trigger: CrawlTrigger): Promise<void> {
    if (ids.length === 0) return;
    for (const id of ids) await this.enqueueCrawl(id, trigger);
    this.logger.log(`Enqueued ${ids.length} sources via ${trigger}`);
  }

  /** Makes the schedules in Redis match the active sources in the database. */
  async syncAllSchedules(): Promise<number> {
    const sources = await this.findCrawlableSources();
    const wanted = new Set(sources.map((s) => crawlSchedulerId(s.id)));

    const removed = await this.removeSchedules((key) => !wanted.has(key));
    await this.removeOrphanedJobs(new Set(sources.map((s) => s.id)));

    for (const source of sources) {
      await this.scheduleSource(source.id, source.crawlFrequency);
    }
    this.logger.log(
      `Registered ${sources.length} crawl schedules (removed ${removed} outdated ones)`,
    );
    return sources.length;
  }

  /**
   * Render's free tier can be asleep or restarting when a crawl is due, and
   * registering a schedule only plans its next run. So any source with no crawl
   * attempt since its last due time gets one now.
   */
  async enqueueMissedCrawls(now: Date = new Date()): Promise<number> {
    const sources = await this.findCrawlableSources();
    const lastAttempts = await this.sourceRepository.findLastCrawlAttempts(
      sources.map((s) => s.id),
    );

    const missed = sources.filter((source) => {
      const { lastDue } =
        CRAWL_PATTERNS[source.crawlFrequency as keyof typeof CRAWL_PATTERNS];
      const lastAttempt = lastAttempts.get(source.id);
      return !lastAttempt || lastAttempt < lastDue(now);
    });
    for (const source of missed) {
      await this.enqueueCrawl(source.id, 'CATCH_UP', now);
    }
    if (missed.length > 0) {
      this.logger.log(`Catching up on ${missed.length} missed crawls`);
    }
    return missed.length;
  }

  /** Adds or replaces the source's schedule. */
  async scheduleSource(sourceId: string, frequency: CrawlFrequency) {
    if (
      frequency === CrawlFrequency.MANUAL ||
      usesExternalCron(this.configService)
    ) {
      return;
    }
    await this.crawlQueue.upsertJobScheduler(
      crawlSchedulerId(sourceId),
      { pattern: CRAWL_PATTERNS[frequency].pattern, tz: IST_TIME_ZONE },
      {
        name: 'crawl',
        data: { sourceId, trigger: 'SCHEDULED' satisfies CrawlTrigger },
        opts: CRAWL_JOB_OPTIONS,
      },
    );
  }

  async unscheduleSource(sourceId: string) {
    if (usesExternalCron(this.configService)) return;
    await this.crawlQueue.removeJobScheduler(crawlSchedulerId(sourceId));
  }

  private async enqueueCrawl(
    sourceId: string,
    trigger: CrawlTrigger,
    now: Date = new Date(),
  ) {
    await this.crawlQueue.add(
      'crawl',
      { sourceId, trigger },
      { ...CRAWL_JOB_OPTIONS, jobId: crawlJobId(trigger, sourceId, now) },
    );
  }

  private async findCrawlableSources(): Promise<SourceEntity[]> {
    const { items } = await this.sourceRepository.findAll({
      status: SourceStatus.ACTIVE,
      take: 1000,
    });
    return items.filter(isCrawlable);
  }

  /** Also removes entries written by older versions, whose keys are hashes. */
  private async removeSchedules(
    shouldRemove: (key: string) => boolean = () => true,
  ): Promise<number> {
    const schedulers = await this.crawlQueue.getJobSchedulers(0, -1, true);
    const outdated = schedulers.filter(({ key }) => shouldRemove(key));
    for (const { key } of outdated) {
      await this.crawlQueue.removeJobScheduler(key);
    }
    return outdated.length;
  }

  /** Drops queued crawls of sources that have since been paused or deleted. */
  private async removeOrphanedJobs(activeSourceIds: Set<string>) {
    const jobs = await this.crawlQueue.getJobs(['waiting', 'delayed']);
    await Promise.all(
      jobs
        .filter(
          (job) =>
            job?.data?.sourceId && !activeSourceIds.has(job.data.sourceId),
        )
        .map((job) => job.remove()),
    );
  }
}
