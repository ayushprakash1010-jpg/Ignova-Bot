import { Module } from '@nestjs/common';
import { AnalyticsModule } from '../analytics/analytics.module';
import { DailyActivityService } from './application/daily-activity.service';
import { DailySummaryCron } from './application/daily-summary.cron';
import { DailyActivityController } from './presentation/daily-activity.controller';

@Module({
  imports: [AnalyticsModule],
  controllers: [DailyActivityController],
  providers: [DailyActivityService, DailySummaryCron],
  exports: [DailySummaryCron],
})
export class DailySummaryModule {}
