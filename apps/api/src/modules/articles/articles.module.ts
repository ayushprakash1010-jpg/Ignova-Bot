import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ArticleRepository } from './infrastructure/article.repository';
import { AnalysisProcessor } from './application/analysis.processor';
import { EmbeddingProcessor } from './application/embedding.processor';
import { HtmlCodeCleanupService } from './application/html-code-cleanup.service';
import { ArticlesController } from './presentation/articles.controller';
import { QUEUES } from '../../infrastructure/queue/queue.constants';

@Module({
  imports: [
    BullModule.registerQueue(
      { name: QUEUES.ANALYSIS },
      { name: QUEUES.EMBEDDING },
      { name: QUEUES.GENERATION },
    ),
  ],
  controllers: [ArticlesController],
  providers: [
    ArticleRepository,
    AnalysisProcessor,
    EmbeddingProcessor,
    HtmlCodeCleanupService,
  ],
  exports: [ArticleRepository],
})
export class ArticlesModule {}
