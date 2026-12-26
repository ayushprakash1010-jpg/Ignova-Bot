import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { webBaseUrl } from '../../../common/utils/cover-url';
import { usesExternalCron } from '../../../common/utils/runtime-mode';
import { JobRunService } from '../../job-runs/application/job-run.service';
import { SystemStatusService } from '../../job-runs/application/system-status.service';
import {
  SummaryInput,
  summarySubject,
  summaryText,
} from '../domain/summary-text';
import { DailyActivityService } from './daily-activity.service';

const SEND_TIMEOUT_MS = 20 * 1000;

/**
 * Writes one short report a day, after the morning's jobs. It is kept with the
 * job's run and sent to HEALTH_SUMMARY_WEBHOOK_URL when that is set, e.g. a
 * Make.com scenario that emails it. Render Free can't send email itself.
 */
@Injectable()
export class DailySummaryCron {
  private readonly logger = new Logger(DailySummaryCron.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly jobRuns: JobRunService,
    private readonly systemStatus: SystemStatusService,
    private readonly dailyActivity: DailyActivityService,
  ) {}

  @Cron('0 10 * * *', { timeZone: 'Asia/Kolkata' })
  async scheduledSummary() {
    if (usesExternalCron(this.configService)) return;
    await this.jobRuns.run('summary', 'SCHEDULED', () => this.sendSummary());
  }

  async sendSummary(
    now = new Date(),
  ): Promise<{ sent: boolean; text: string; errors: string[] }> {
    const [activity, status] = await Promise.all([
      this.dailyActivity.getActivity(now),
      this.systemStatus.getStatus(now),
    ]);
    const summary: SummaryInput = {
      activity,
      problems: status.problems.map(({ message }) => message),
      webUrl: webBaseUrl(this.configService),
    };
    const text = summaryText(summary);

    const url = this.configService.get<string>('HEALTH_SUMMARY_WEBHOOK_URL');
    if (!url?.trim()) {
      this.logger.log(`Daily summary (no webhook is set):\n${text}`);
      return { sent: false, text, errors: [] };
    }
    if (url.trim() === this.configService.get('COMPANY_PAGE_WEBHOOK_URL')) {
      // That scenario would put the report on the company page.
      const error =
        'The summary was not sent: HEALTH_SUMMARY_WEBHOOK_URL is the webhook that posts to LinkedIn. It needs one of its own.';
      return { sent: false, text, errors: [error] };
    }

    const error = await this.post(url.trim(), {
      subject: summarySubject(summary),
      text,
      problems: summary.problems,
      activity,
      createdAt: now.toISOString(),
    });
    return { sent: !error, text, errors: error ? [error] : [] };
  }

  /**
   * What went wrong, or null. The reason never holds the address: whoever knows
   * a webhook's address can post to it.
   */
  private async post(url: string, body: object): Promise<string | null> {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      await response.body?.cancel();
      return response.ok
        ? null
        : `The summary was not delivered. HEALTH_SUMMARY_WEBHOOK_URL answered HTTP ${response.status}.`;
    } catch (err: any) {
      const reason =
        err?.name === 'TimeoutError'
          ? `did not answer within ${SEND_TIMEOUT_MS / 1000} seconds`
          : 'could not be reached';
      return `The summary was not delivered. HEALTH_SUMMARY_WEBHOOK_URL ${reason}.`;
    }
  }
}
