import {
  Controller,
  Post,
  Param,
  Headers,
  HttpCode,
  HttpStatus,
  UnauthorizedException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { PublisherCron } from '../scheduler/application/publisher.cron';
import { AiNewsHunterCron } from '../sources/application/ai-news-hunter.cron';
import { CrawlSchedulerService } from '../sources/application/crawl-scheduler.service';
import { OriginalContentCron } from '../content/application/original-content.cron';
import { ClusterFinalizationCron } from '../story-clustering/application/cluster-finalization.cron';
import { TrendDetectionCron } from '../trend-detection/application/trend-detection.cron';
import { DailySummaryCron } from '../daily-summary/application/daily-summary.cron';
import {
  JOB_NAMES,
  JobName,
  JobOutcome,
  JobResult,
  JobRunService,
} from '../job-runs/application/job-run.service';

function isJobName(value: string): value is JobName {
  return (JOB_NAMES as readonly string[]).includes(value);
}

@Controller('internal/cron')
export class InternalCronController {
  private readonly logger = new Logger(InternalCronController.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly jobRuns: JobRunService,
    private readonly publisherCron: PublisherCron,
    private readonly newsHunter: AiNewsHunterCron,
    private readonly crawlScheduler: CrawlSchedulerService,
    private readonly playbookCron: OriginalContentCron,
    private readonly clusterCron: ClusterFinalizationCron,
    private readonly trendCron: TrendDetectionCron,
    private readonly summaryCron: DailySummaryCron,
  ) {}

  @Post(':job')
  @HttpCode(HttpStatus.ACCEPTED)
  async triggerJob(
    @Param('job') job: string,
    @Headers('x-cron-secret') secret?: string,
  ) {
    this.assertValidSecret(secret);

    if (!isJobName(job)) {
      throw new BadRequestException(
        `Unknown cron job "${job}". Allowed: ${JOB_NAMES.join(', ')}`,
      );
    }

    const alreadyRunning = this.jobRuns.isRunning(job);
    if (!alreadyRunning) {
      // Answer 202 right away: cron-job.org gives up after 30 seconds, and jobs
      // take longer. How the run ends is recorded and shown on the dashboard.
      void this.dispatch(job);
    }

    return {
      accepted: true,
      job,
      status: alreadyRunning ? 'already_running' : 'dispatched',
      timestamp: new Date().toISOString(),
    };
  }

  private async dispatch(job: JobName): Promise<void> {
    const start = Date.now();
    this.logger.log(`[External Cron] Starting "${job}"...`);
    const outcome = await this.runJob(job);
    this.logger.log(
      `[External Cron] "${job}" ended ${outcome.status} in ${Date.now() - start}ms`,
    );
  }

  private runJob(job: JobName): Promise<JobOutcome<JobResult>> {
    switch (job) {
      case 'publish':
        return this.jobRuns.run(
          job,
          'EXTERNAL_CRON',
          () => this.publisherCron.publishDuePosts(),
          { isIdle: ({ processed }) => processed === 0 },
        );
      case 'hunter':
        return this.jobRuns.run(job, 'EXTERNAL_CRON', () =>
          this.newsHunter.runNewsHunter(),
        );
      case 'playbooks':
        return this.jobRuns.run(job, 'EXTERNAL_CRON', () =>
          this.playbookCron.generateDailyPlaybooks(),
        );
      case 'crawl':
        return this.jobRuns.run(job, 'EXTERNAL_CRON', async () => ({
          queued:
            await this.crawlScheduler.enqueueAllActiveSources('EXTERNAL_CRON'),
        }));
      case 'clusters':
        return this.jobRuns.run(
          job,
          'EXTERNAL_CRON',
          () => this.clusterCron.finalizeClusters(),
          { isIdle: ({ finalized }) => finalized === 0 },
        );
      case 'trends':
        return this.jobRuns.run(job, 'EXTERNAL_CRON', () =>
          this.trendCron.handleCron(),
        );
      case 'summary':
        return this.jobRuns.run(job, 'EXTERNAL_CRON', () =>
          this.summaryCron.sendSummary(),
        );
    }
  }

  private assertValidSecret(provided?: string): void {
    const expected = this.configService.get<string>('CRON_SECRET');
    if (!expected) {
      throw new UnauthorizedException('CRON_SECRET is not configured');
    }
    if (!provided) {
      throw new UnauthorizedException('Missing X-Cron-Secret header');
    }
    const expectedBuf = Buffer.from(expected, 'utf8');
    const providedBuf = Buffer.from(provided, 'utf8');
    if (
      expectedBuf.length !== providedBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, providedBuf)
    ) {
      throw new UnauthorizedException('Invalid cron secret');
    }
  }
}
