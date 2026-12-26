import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { QUEUES } from '../../../infrastructure/queue/queue.constants';
import { DAY_MS, formatIst } from '../../../common/utils/ist-time';
import { withTimeout } from '../../../common/utils/with-timeout';
import { JOB_NAMES, JobName, JobStatus } from './job-run.service';

const CHECK_TIMEOUT_MS = 5000;
const RUN_LOOKBACK_DAYS = 7;
const CRAWL_LOOKBACK_DAYS = 8;
/** Jobs that must run every day. A gap longer than this means a run was missed. */
const DAILY_JOBS: JobName[] = ['hunter', 'playbooks', 'summary'];
const DAILY_JOB_MAX_GAP_MS = 26 * 60 * 60 * 1000;
const FAILED_JOBS_TO_READ = 50;
const MAX_REASON_LENGTH = 220;

const JOB_LABELS: Record<JobName, string> = {
  publish: 'Publishing',
  hunter: 'The news hunter',
  playbooks: 'The playbook writer',
  crawl: 'The feed crawl',
  clusters: 'Story clustering',
  trends: 'Trend detection',
  summary: 'The daily summary',
};

const QUEUE_LABELS: Record<string, string> = {
  [QUEUES.CRAWL]: 'feed crawl',
  [QUEUES.ANALYSIS]: 'article analysis',
  [QUEUES.EMBEDDING]: 'duplicate check',
  [QUEUES.GENERATION]: 'draft writing',
};

export interface JobView {
  job: JobName;
  status: JobStatus;
  trigger: string;
  startedAt: Date;
  finishedAt: Date | null;
  error: string | null;
  lastSucceededAt: Date | null;
}

export interface QueueView {
  queue: string;
  waiting: number;
  active: number;
  delayed: number;
  failed: number;
  failedLast24h: number;
  lastFailure: { reason: string; at: string } | null;
}

export interface Problem {
  area: 'job' | 'queue' | 'source';
  message: string;
}

export interface SystemStatus {
  jobs: JobView[];
  queues: QueueView[];
  failingSources: Array<{ id: string; name: string; error: string | null }>;
  /** Plain sentences for the dashboard. Empty when all is well. */
  problems: Problem[];
  checkedAt: string;
}

/** What Gemini's SDK wraps around the actual reason. */
const GEMINI_PREFIX =
  /^\[GoogleGenerativeAI Error\]: (Error fetching from \S+ )?/;
const GEMINI_DETAILS = / \[\{"@type".*$/s;

const shorten = (text: string) => {
  const reason = text
    .replace(GEMINI_PREFIX, 'Gemini: ')
    .replace(GEMINI_DETAILS, '');
  return reason.length > MAX_REASON_LENGTH
    ? `${reason.slice(0, MAX_REASON_LENGTH).trimEnd()}…`
    : reason;
};

/** Answers "did last night's jobs run, and is anything stuck?" */
@Injectable()
export class SystemStatusService {
  private readonly logger = new Logger(SystemStatusService.name);
  private readonly queues: Queue[];

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(QUEUES.CRAWL) crawlQueue: Queue,
    @InjectQueue(QUEUES.ANALYSIS) analysisQueue: Queue,
    @InjectQueue(QUEUES.EMBEDDING) embeddingQueue: Queue,
    @InjectQueue(QUEUES.GENERATION) generationQueue: Queue,
  ) {
    this.queues = [crawlQueue, analysisQueue, embeddingQueue, generationQueue];
  }

  async getStatus(now = new Date()): Promise<SystemStatus> {
    const problems: Problem[] = [];

    const [jobs, queues, failingSources] = await Promise.all([
      this.getJobs(now),
      this.getQueues(now).catch((err: any) => {
        this.logger.error(`Queue status check failed: ${err?.message}`);
        problems.push({
          area: 'queue',
          message:
            'The job queue (Redis) is not answering, so crawling and draft writing have stopped.',
        });
        return [] as QueueView[];
      }),
      this.getFailingSources(now),
    ]);

    for (const run of jobs) {
      const label = JOB_LABELS[run.job];
      const when = formatIst(run.startedAt);
      const reason = run.error ? `: ${shorten(run.error)}` : '.';
      if (run.status === 'FAILED') {
        problems.push({
          area: 'job',
          message: `${label} failed on ${when}${reason}`,
        });
      } else if (run.status === 'PARTIAL') {
        problems.push({
          area: 'job',
          message: `${label} ran on ${when}, but part of it failed${reason}`,
        });
      } else if (
        DAILY_JOBS.includes(run.job) &&
        now.getTime() - run.startedAt.getTime() > DAILY_JOB_MAX_GAP_MS
      ) {
        problems.push({
          area: 'job',
          message: `${label} should run every day but has not run since ${when}.`,
        });
      }
    }

    for (const queue of queues) {
      if (queue.failedLast24h === 0) continue;
      const count =
        queue.failedLast24h >= FAILED_JOBS_TO_READ
          ? `${FAILED_JOBS_TO_READ}+`
          : String(queue.failedLast24h);
      problems.push({
        area: 'queue',
        message: `${count} ${QUEUE_LABELS[queue.queue]} ${
          queue.failedLast24h === 1 ? 'task' : 'tasks'
        } failed in the last 24 hours. Latest reason: ${shorten(
          queue.lastFailure?.reason || 'not given',
        )}`,
      });
    }

    if (failingSources.length > 0) {
      const names = failingSources.slice(0, 3).map((s) => s.name);
      const more = failingSources.length - names.length;
      problems.push({
        area: 'source',
        message: `${failingSources.length} ${
          failingSources.length === 1 ? 'source' : 'sources'
        } could not be read on the last crawl: ${names.join(', ')}${
          more > 0 ? ` and ${more} more` : ''
        }.`,
      });
    }

    return {
      jobs,
      queues,
      failingSources,
      problems,
      checkedAt: now.toISOString(),
    };
  }

  /**
   * The public part, for the keep-alive check. It gives names, times and counts
   * only: error text can name hosts or accounts, so it stays behind the login.
   */
  async getPublicSummary(now = new Date()) {
    const [jobs, queues] = await Promise.all([
      this.getJobs(now).catch(() => null),
      this.getQueueCounts().catch(() => null),
    ]);
    return {
      jobs: jobs
        ? Object.fromEntries(
            jobs.map(({ job, status, startedAt, finishedAt }) => [
              job,
              { status, startedAt, finishedAt },
            ]),
          )
        : null,
      queues: queues
        ? Object.fromEntries(
            queues.map(({ queue, ...counts }) => [queue, counts]),
          )
        : null,
    };
  }

  /** The newest run of each job, plus when it last fully worked. */
  private async getJobs(now: Date): Promise<JobView[]> {
    const runs = await this.prisma.jobRun.findMany({
      where: {
        startedAt: {
          gte: new Date(now.getTime() - RUN_LOOKBACK_DAYS * DAY_MS),
        },
      },
      orderBy: { startedAt: 'desc' },
      take: 500,
    });

    return JOB_NAMES.flatMap((job) => {
      const latest = runs.find((run) => run.job === job);
      if (!latest) return [];
      return [
        {
          job,
          status: latest.status as JobStatus,
          trigger: latest.trigger,
          startedAt: latest.startedAt,
          finishedAt: latest.finishedAt,
          error: latest.error,
          lastSucceededAt:
            runs.find((run) => run.job === job && run.status === 'SUCCEEDED')
              ?.startedAt ?? null,
        },
      ];
    });
  }

  private getQueueCounts() {
    return withTimeout(
      Promise.all(
        this.queues.map(async (queue) => {
          const counts = await queue.getJobCounts(
            'waiting',
            'active',
            'delayed',
            'failed',
          );
          return {
            queue: queue.name,
            waiting: counts.waiting ?? 0,
            active: counts.active ?? 0,
            delayed: counts.delayed ?? 0,
            failed: counts.failed ?? 0,
          };
        }),
      ),
      CHECK_TIMEOUT_MS,
      'Redis',
    );
  }

  private async getQueues(now: Date): Promise<QueueView[]> {
    const counts = await this.getQueueCounts();
    const since = now.getTime() - DAY_MS;

    return withTimeout(
      Promise.all(
        counts.map(async (count, i) => {
          // Newest first. Old failures stay in Redis for a while, so only the last day counts.
          const failed =
            count.failed > 0
              ? await this.queues[i].getFailed(0, FAILED_JOBS_TO_READ - 1)
              : [];
          const recent = failed.filter((job) => (job.finishedOn ?? 0) >= since);
          const latest = recent[0];
          return {
            ...count,
            failedLast24h: recent.length,
            lastFailure: latest
              ? {
                  reason: latest.failedReason || 'No reason recorded',
                  at: new Date(latest.finishedOn as number).toISOString(),
                }
              : null,
          };
        }),
      ),
      CHECK_TIMEOUT_MS,
      'Redis',
    );
  }

  /** Active sources whose most recent crawl returned nothing because of an error. */
  private async getFailingSources(now: Date) {
    const latestCrawls = await this.prisma.sourceCrawlHistory.findMany({
      where: {
        startedAt: {
          gte: new Date(now.getTime() - CRAWL_LOOKBACK_DAYS * DAY_MS),
        },
        source: { status: 'ACTIVE' },
      },
      orderBy: { startedAt: 'desc' },
      distinct: ['sourceId'],
      select: {
        errors: true,
        articlesFound: true,
        source: { select: { id: true, name: true, lastError: true } },
      },
    });
    return latestCrawls
      .filter((crawl) => crawl.errors > 0 && crawl.articlesFound === 0)
      .map(({ source }) => ({
        id: source.id,
        name: source.name,
        error: source.lastError,
      }));
  }
}
