import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { TrendDetectionService } from './trend-detection.service';

@Injectable()
export class TrendDetectionCron {
  private readonly logger = new Logger(TrendDetectionCron.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly trendService: TrendDetectionService,
    private readonly configService: ConfigService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async scheduledTrends() {
    if (this.configService.get<string>('USE_EXTERNAL_CRON') === 'true') return;
    await this.handleCron();
  }

  async handleCron(): Promise<{ status: string }> {
    this.logger.log('Running trend detection job');

    const flag = await this.prisma.systemSetting.findUnique({
      where: { key: 'feature.trend_detection' },
    });
    if (flag && flag.value === 'false') {
      this.logger.log('Trend detection feature is disabled.');
      return { status: 'disabled' };
    }

    try {
      await this.trendService.detectTrends(7);
      this.logger.log('Trend detection completed.');
      return { status: 'completed' };
    } catch (error: any) {
      this.logger.error(
        `Error during trend detection: ${error.message}`,
        error.stack,
      );
      return { status: 'error' };
    }
  }
}
