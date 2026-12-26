import { Module } from '@nestjs/common';
import { ContentRepository } from './infrastructure/content.repository';
import { ContentGenerationProcessor } from './application/content-generation.processor';
import { ClusterGenerationProcessor } from './application/cluster-generation.processor';
import { TrendGenerationProcessor } from './application/trend-generation.processor';
import { ContentController } from './presentation/content.controller';
import { TrendDraftsController } from './presentation/trend-drafts.controller';
import { OriginalContentCron } from './application/original-content.cron';
import { DraftQualityService } from './application/draft-quality.service';
import { DraftWriterService } from './application/draft-writer.service';
import { PlaybookResearchService } from './application/playbook-research.service';
import { InfographicService } from './application/infographic.service';
import { StyleExamplesService } from './application/style-examples.service';
import { PostVarietyService } from './application/post-variety.service';
import { RejectLessonsService } from './application/reject-lessons.service';
import { TodayService } from './application/today.service';
import { AnalyticsModule } from '../analytics/analytics.module';
import { SourcesModule } from '../sources/sources.module';

@Module({
  imports: [AnalyticsModule, SourcesModule],
  controllers: [ContentController, TrendDraftsController],
  providers: [
    DraftQualityService,
    StyleExamplesService,
    PostVarietyService,
    RejectLessonsService,
    TodayService,
    DraftWriterService,
    InfographicService,
    ContentRepository,
    ContentGenerationProcessor,
    ClusterGenerationProcessor,
    TrendGenerationProcessor,
    PlaybookResearchService,
    OriginalContentCron,
  ],
  exports: [ContentRepository, OriginalContentCron],
})
export class ContentModule {}
