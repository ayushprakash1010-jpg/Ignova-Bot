import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AiNewsHunterCron } from '../sources/application/ai-news-hunter.cron';
import { OriginalContentCron } from '../content/application/original-content.cron';
import { DailySummaryCron } from '../daily-summary/application/daily-summary.cron';
import {
  JobName,
  JobResult,
  JobRunService,
} from '../job-runs/application/job-run.service';
import {
  IstTimeOfDay,
  atIstTime,
  formatIst,
} from '../../common/utils/ist-time';
import {
  isProduction,
  usesExternalCron,
} from '../../common/utils/runtime-mode';

/** Lets the API settle first; Render's free tier is slow in the first minute. */
const DELAY_AFTER_BOOT_MS = 90 * 1000;
/** The scheduled run plus one catch-up, so a job that crashes the API can't loop. */
const MAX_RUNS_PER_DAY = 2;

interface DailyJob {
  job: JobName;
  dueAt: IstTimeOfDay;
  work: () => Promise<JobResult>;
}

/**
 * Runs today's daily jobs that were missed because the API was asleep or
 * restarting at their time. Internal cron timers only fire while it is awake,
 * and nothing else would notice until the next day.
 *
 * Feed crawls have their own catch-up in CrawlSchedulerService.
 */
@Injectable()
export class JobCatchUpService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(JobCatchUpService.name);
  private readonly dailyJobs: DailyJob[];
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly jobRuns: JobRunService,
    newsHunter: AiNewsHunterCron,
    playbookCron: OriginalContentCron,
    summaryCron: DailySummaryCron,
  ) {
    // Same times as the @Cron decorators on these jobs.
    this.dailyJobs = [
      {
        job: 'hunter',
        dueAt: { hour: 8, minute: 45 },
        work: () => newsHunter.runNewsHunter(),
      },
      {
        job: 'playbooks',
        dueAt: { hour: 9 },
        work: () => playbookCron.generateDailyPlaybooks(),
      },
      // Last, so it reports on the two above.
      {
        job: 'summary',
        dueAt: { hour: 10 },
        work: () => summaryCron.sendSummary(),
      },
    ];
  }

  onApplicationBootstrap() {
    if (
      usesExternalCron(this.configService) ||
      !isProduction(this.configService)
    ) {
      return;
    }
    this.timer = setTimeout(() => {
      this.catchUp().catch((err: any) =>
        this.logger.error(`Job catch-up failed: ${err?.message}`),
      );
    }, DELAY_AFTER_BOOT_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearTimeout(this.timer);
  }

  /** Runs each missed job, one after the other. Returns the ones it ran. */
  async catchUp(now: Date = new Date()): Promise<JobName[]> {
    const ran: JobName[] = [];
    for (const { job, dueAt, work } of this.dailyJobs) {
      const due = atIstTime(now, dueAt);
      if (now < due) continue; // Today's run is still to come.

      const runs = await this.prisma.jobRun.findMany({
        where: { job, startedAt: { gte: due } },
        select: { status: true },
      });
      const done = runs.some(({ status }) =>
        ['SUCCEEDED', 'PARTIAL', 'RUNNING'].includes(status),
      );
      if (done || runs.length >= MAX_RUNS_PER_DAY) continue;

      this.logger.log(
        `"${job}" was due ${formatIst(due)} and has not completed; running it now.`,
      );
      await this.jobRuns.run(job, 'CATCH_UP', work);
      ran.push(job);
    }
    return ran;
  }
}
