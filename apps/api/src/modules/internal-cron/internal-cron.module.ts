import { Module } from '@nestjs/common';
import { InternalCronController } from './internal-cron.controller';
import { JobCatchUpService } from './job-catch-up.service';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { SourcesModule } from '../sources/sources.module';
import { ContentModule } from '../content/content.module';
import { StoryClusteringModule } from '../story-clustering/story-clustering.module';
import { TrendDetectionModule } from '../trend-detection/trend-detection.module';
import { DailySummaryModule } from '../daily-summary/daily-summary.module';

@Module({
  imports: [
    SchedulerModule,
    SourcesModule,
    ContentModule,
    StoryClusteringModule,
    TrendDetectionModule,
    DailySummaryModule,
  ],
  controllers: [InternalCronController],
  providers: [JobCatchUpService],
})
export class InternalCronModule {}
