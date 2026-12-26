import 'reflect-metadata';
import { Type } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AuthModuleOptions } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { ContentModule } from './content.module';
import { DraftWriterService } from './application/draft-writer.service';
import { DraftQualityService } from './application/draft-quality.service';
import { StyleExamplesService } from './application/style-examples.service';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { SettingsCacheService } from '../../common/cache/settings-cache.service';
import { PromptService } from '../prompts/infrastructure/prompt.service';
import { LlmService } from '../llm/llm.service';
import { ObservabilityService } from '../observability/observability.service';
import { BrandVoiceService } from '../brand-intelligence/application/brand-voice.service';
import { FeedbackService } from '../feedback/application/feedback.service';
import { JobRunService } from '../job-runs/application/job-run.service';
import { ArticleExtractorService } from '../sources/application/article-extractor.service';
import { GoogleNewsService } from '../sources/application/google-news.service';
import { AnalyticsService } from '../analytics/analytics.service';

/**
 * Services this module gets from other modules (global modules, SourcesModule
 * and the auth guard). They are mocked here; anything else a content class
 * depends on must be registered in ContentModule itself.
 */
const EXTERNAL_DEPENDENCIES: unknown[] = [
  PrismaService,
  SettingsCacheService,
  PromptService,
  LlmService,
  ObservabilityService,
  BrandVoiceService,
  FeedbackService,
  JobRunService,
  ArticleExtractorService,
  GoogleNewsService,
  AnalyticsService,
  EventEmitter2,
  ConfigService,
  AuthModuleOptions,
];

function mockExternalOnly(token: unknown) {
  if (EXTERNAL_DEPENDENCIES.includes(token)) return {};
  const name = typeof token === 'function' ? token.name : String(token);
  throw new Error(
    `${name} is not provided by ContentModule. Register it in content.module.ts, or add it to EXTERNAL_DEPENDENCIES if another module provides it.`,
  );
}

async function compileContentModule() {
  const providers: Type[] = Reflect.getMetadata('providers', ContentModule);
  const controllers: Type[] = Reflect.getMetadata('controllers', ContentModule);
  const moduleRef = await Test.createTestingModule({ controllers, providers })
    .useMocker(mockExternalOnly)
    .compile();
  return { moduleRef, providers, controllers };
}

/**
 * Nest resolves constructor dependencies only at boot, so a wiring mistake
 * passes type-checking and unit tests and then crashes the API on Render.
 */
describe('ContentModule wiring', () => {
  it('constructs every provider and controller the module declares', async () => {
    const { moduleRef, providers, controllers } = await compileContentModule();

    for (const type of [...providers, ...controllers]) {
      expect(moduleRef.get(type)).toBeInstanceOf(type);
    }
  });

  it('gives the writer the real quality and style services from this module', async () => {
    const { moduleRef } = await compileContentModule();

    const writer = moduleRef.get(DraftWriterService) as any;
    expect(writer.qualityService).toBeInstanceOf(DraftQualityService);
    expect(writer.styleExamples).toBeInstanceOf(StyleExamplesService);
  });
});
