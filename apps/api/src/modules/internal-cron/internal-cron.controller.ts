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

@Controller('internal/cron')
export class InternalCronController {
  private readonly logger = new Logger(InternalCronController.name);
  private readonly runningJobs = new Set<string>();

  constructor(
    private readonly configService: ConfigService,
    private readonly publisherCron: PublisherCron,
    private readonly newsHunter: AiNewsHunterCron,
    private readonly crawlScheduler: CrawlSchedulerService,
    private readonly playbookCron: OriginalContentCron,
    private readonly clusterCron: ClusterFinalizationCron,
    private readonly trendCron: TrendDetectionCron,
  ) {}

  @Post(':job')
  @HttpCode(HttpStatus.ACCEPTED)
  async triggerJob(
    @Param('job') job: string,
    @Headers('x-cron-secret') secret?: string,
  ) {
    this.assertValidSecret(secret);

    const allowed = [
      'publish',
      'hunter',
      'playbooks',
      'crawl',
      'clusters',
      'trends',
    ];
    if (!allowed.includes(job)) {
      throw new BadRequestException(
        `Unknown cron job "${job}". Allowed: ${allowed.join(', ')}`,
      );
    }

    if (this.runningJobs.has(job)) {
      return {
        accepted: true,
        job,
        status: 'already_running',
        timestamp: new Date().toISOString(),
      };
    }

    // Dispatch asynchronously and return 202 immediately so Render Free + cron-job.org 30s timeout never fails
    this.runningJobs.add(job);
    void this.runAsync(job).finally(() => {
      this.runningJobs.delete(job);
    });

    return {
      accepted: true,
      job,
      status: 'dispatched',
      timestamp: new Date().toISOString(),
    };
  }

  private async runAsync(job: string): Promise<void> {
    const start = Date.now();
    try {
      this.logger.log(`[External Cron] Starting "${job}"...`);
      switch (job) {
        case 'publish':
          await this.publisherCron.publishDuePosts();
          break;
        case 'hunter':
          await this.newsHunter.runNewsHunter();
          break;
        case 'playbooks':
          await this.playbookCron.generateOriginalThoughtLeadership();
          break;
        case 'crawl':
          await this.crawlScheduler.enqueueAllActiveSources('EXTERNAL_CRON');
          break;
        case 'clusters':
          await this.clusterCron.finalizeClusters();
          break;
        case 'trends':
          await this.trendCron.handleCron();
          break;
      }
      this.logger.log(
        `[External Cron] Completed "${job}" in ${Date.now() - start}ms`,
      );
    } catch (err: any) {
      this.logger.error(
        `[External Cron] Job "${job}" failed: ${err.message}`,
        err.stack,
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
