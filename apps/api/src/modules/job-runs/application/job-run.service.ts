import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as Sentry from '@sentry/node';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { DAY_MS } from '../../../common/utils/ist-time';

export const JOB_NAMES = [
  'publish',
  'hunter',
  'playbooks',
  'crawl',
  'clusters',
  'trends',
  'summary',
] as const;
export type JobName = (typeof JOB_NAMES)[number];

export type JobTrigger = 'SCHEDULED' | 'EXTERNAL_CRON' | 'CATCH_UP';
export type JobStatus = 'RUNNING' | 'SUCCEEDED' | 'PARTIAL' | 'FAILED';

/** `errors` lists what went wrong when the rest of the job's work still went through. */
export type JobResult = { errors?: string[]; [detail: string]: unknown };

export interface JobOutcome<T> {
  /** SKIPPED: the same job was already running, so nothing was started. */
  status: Exclude<JobStatus, 'RUNNING'> | 'SKIPPED';
  result?: T;
  error?: string;
}

interface RunOptions<T> {
  /**
   * For jobs that tick every few minutes: true when a tick had nothing to do,
   * so it isn't worth a row. Failures are always recorded.
   */
  isIdle?: (result: T) => boolean;
}

const KEEP_RUNS_DAYS = 30;
const MAX_ERROR_LENGTH = 1000;
/** A job that ticks every minute records the same failure at most this often. */
const REPEATED_FAILURE_MS = 60 * 60 * 1000;

/**
 * Runs scheduled jobs and records how each run ended in `job_runs`, so a missed
 * or failed run can be shown in the app instead of only in Render's logs.
 *
 * It also stops a job from running twice at once in this process, whichever way
 * it was started. Recording problems never stop the job itself.
 */
@Injectable()
export class JobRunService implements OnApplicationBootstrap {
  private readonly logger = new Logger(JobRunService.name);
  private readonly running = new Set<JobName>();
  private readonly lastFailure = new Map<
    JobName,
    { error: string; at: number }
  >();

  constructor(private readonly prisma: PrismaService) {}

  /** A run still marked RUNNING at boot was cut off by the restart. */
  async onApplicationBootstrap() {
    await this.safely('mark interrupted runs', () =>
      this.prisma.jobRun.updateMany({
        where: { status: 'RUNNING' },
        data: {
          status: 'FAILED',
          finishedAt: new Date(),
          error: 'Interrupted: the API restarted while this job was running.',
        },
      }),
    );
  }

  isRunning(job: JobName): boolean {
    return this.running.has(job);
  }

  async run<T extends JobResult>(
    job: JobName,
    trigger: JobTrigger,
    work: () => Promise<T>,
    options: RunOptions<T> = {},
  ): Promise<JobOutcome<T>> {
    if (this.running.has(job)) {
      this.logger.warn(`Job "${job}" is already running; ${trigger} skipped.`);
      return { status: 'SKIPPED' };
    }

    this.running.add(job);
    const startedAt = new Date();
    try {
      // A ticking job gets its row at the end, once it is known to have done something.
      const runId = options.isIdle
        ? null
        : await this.recordStart(job, trigger, startedAt);

      let outcome: JobOutcome<T>;
      try {
        const result = await work();
        const errors = (result?.errors ?? []).filter(Boolean);
        outcome = {
          status: errors.length > 0 ? 'PARTIAL' : 'SUCCEEDED',
          result,
          error: errors.length > 0 ? errors.join(' | ') : undefined,
        };
      } catch (err: any) {
        this.logger.error(`Job "${job}" failed: ${err?.message}`, err?.stack);
        Sentry.captureException(err);
        outcome = { status: 'FAILED', error: err?.message || String(err) };
      }

      if (this.isWorthRecording(job, outcome, options)) {
        await this.recordFinish(runId, job, trigger, startedAt, outcome);
      }
      return outcome;
    } finally {
      this.running.delete(job);
    }
  }

  private isWorthRecording<T extends JobResult>(
    job: JobName,
    outcome: JobOutcome<T>,
    options: RunOptions<T>,
  ): boolean {
    if (!options.isIdle) return true;

    if (outcome.error) {
      const previous = this.lastFailure.get(job);
      const now = Date.now();
      const repeated =
        previous?.error === outcome.error &&
        now - previous.at < REPEATED_FAILURE_MS;
      if (!repeated) {
        this.lastFailure.set(job, { error: outcome.error, at: now });
      }
      return !repeated;
    }

    // The first good tick after a failure is recorded, so the failure stops showing.
    if (this.lastFailure.delete(job)) return true;
    return !(outcome.result && options.isIdle(outcome.result));
  }

  private async recordStart(
    job: JobName,
    trigger: JobTrigger,
    startedAt: Date,
  ): Promise<string | null> {
    const row = await this.safely('record job start', async () => {
      await this.prisma.jobRun.deleteMany({
        where: {
          startedAt: {
            lt: new Date(startedAt.getTime() - KEEP_RUNS_DAYS * DAY_MS),
          },
        },
      });
      return this.prisma.jobRun.create({
        data: { job, trigger, status: 'RUNNING', startedAt },
        select: { id: true },
      });
    });
    return row?.id ?? null;
  }

  private async recordFinish<T>(
    runId: string | null,
    job: JobName,
    trigger: JobTrigger,
    startedAt: Date,
    outcome: JobOutcome<T>,
  ): Promise<void> {
    const data = {
      status: outcome.status,
      finishedAt: new Date(),
      error: outcome.error?.slice(0, MAX_ERROR_LENGTH) ?? null,
      result: outcome.result
        ? (JSON.parse(JSON.stringify(outcome.result)) as Prisma.InputJsonValue)
        : undefined,
    };
    await this.safely('record job result', () =>
      runId
        ? this.prisma.jobRun.update({ where: { id: runId }, data })
        : this.prisma.jobRun.create({
            data: { job, trigger, startedAt, ...data },
          }),
    );
  }

  private async safely<R>(
    what: string,
    action: () => Promise<R>,
  ): Promise<R | null> {
    try {
      return await action();
    } catch (err: any) {
      this.logger.warn(`Could not ${what}: ${err?.message}`);
      return null;
    }
  }
}
