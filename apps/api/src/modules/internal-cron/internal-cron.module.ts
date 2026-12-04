import { Module } from '@nestjs/common';
import { InternalCronController } from './internal-cron.controller';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { SourcesModule } from '../sources/sources.module';
import { ContentModule } from '../content/content.module';
import { StoryClusteringModule } from '../story-clustering/story-clustering.module';
import { TrendDetectionModule } from '../trend-detection/trend-detection.module';

@Module({
  imports: [
    SchedulerModule,
    SourcesModule,
    ContentModule,
    StoryClusteringModule,
    TrendDetectionModule,
  ],
  controllers: [InternalCronController],
})
export class InternalCronModule {}
