import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { OnEvent, EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { SettingsCacheService } from '../../../common/cache/settings-cache.service';
import { ContentRepository } from '../infrastructure/content.repository';
import { DomainEvents } from '@ignova/shared-types';
import { startOfIstDay } from '../../../common/utils/ist-time';
import { publishersToCredit } from '../../sources/domain/publisher';
import { dominantTopic } from '../domain/topics';
import { DraftWriterService } from './draft-writer.service';

export const TREND_WRITING_FLAG = 'feature.trend_auto_generation';

@Injectable()
export class TrendGenerationProcessor {
  private readonly logger = new Logger(TrendGenerationProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsCacheService,
    private readonly contentRepository: ContentRepository,
    private readonly draftWriter: DraftWriterService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /**
   * Drafts a new trend by itself, within limits: raw category and place trends
   * ("India", "MANUFACTURING_IN_INDIA") make noisy drafts.
   */
  @OnEvent(DomainEvents.TREND_DETECTED, { async: true })
  async handleTrendDetected(payload: { trendId: string }) {
    try {
      const trend = await this.prisma.trend.findUnique({
        where: { id: payload.trendId },
        select: { id: true, name: true, type: true },
      });
      if (!trend) return;

      if (
        (await this.settings.get('feature.auto_generation', 'true')) === 'false'
      )
        return;
      if (!(await this.isTrendWritingOn())) {
        this.logger.log(
          `Trend writing is off; "${trend.name}" stays in the trends list only.`,
        );
        return;
      }
      if (trend.type !== 'TECHNOLOGY') return;

      const todaysTrendDrafts = await this.prisma.contentDraft.count({
        where: {
          sourceType: 'TREND',
          createdAt: { gte: startOfIstDay() },
          status: { notIn: ['REJECTED', 'ARCHIVED'] },
        },
      });
      if (todaysTrendDrafts >= 1) return;

      await this.writeDraft(trend.id);
    } catch (error: any) {
      this.logger.error(
        `No draft for trend ${payload.trendId}: ${error.message}`,
        error.stack,
      );
    }
  }

  /**
   * What the "Write a post" button does. The answer is a draft to open, or an
   * error that says why there is none.
   */
  async writeOnRequest(trendId: string): Promise<{ draftId: string }> {
    if (!(await this.isTrendWritingOn())) {
      throw new BadRequestException(
        'Writing posts about trends is turned off.',
      );
    }
    const existing = await this.prisma.contentDraft.findFirst({
      where: { trendId, status: { notIn: ['REJECTED', 'ARCHIVED'] } },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    return { draftId: existing?.id ?? (await this.writeDraft(trendId)) };
  }

  private async isTrendWritingOn(): Promise<boolean> {
    return (await this.settings.get(TREND_WRITING_FLAG, 'false')) === 'true';
  }

  /** Writes and saves the draft. Only then does the trend count as processed. */
  private async writeDraft(trendId: string): Promise<string> {
    const trend = await this.prisma.trend.findUnique({
      where: { id: trendId },
      include: {
        trendArticles: {
          include: { article: { include: { analysis: true, source: true } } },
          orderBy: { relevance: 'desc' },
          take: 5,
        },
      },
    });
    if (!trend) throw new NotFoundException('Trend not found');

    const articles = trend.trendArticles.map((ta) => ta.article);
    const written = await this.draftWriter.write({
      topicKey: dominantTopic(articles.map((a) => a.topic)),
      sourceKind: 'trend',
      runType: 'trend-generation',
      contextId: trend.id,
      material: {
        title: `${trend.name} (${trend.type.toLowerCase()} trend)`,
        sourceName: publishersToCredit(articles).join(', ') || undefined,
        sourceText: articles
          .map(
            (a, i) =>
              `${i + 1}. ${a.title}${a.analysis?.summary ? `\n${a.analysis.summary}` : ''}`,
          )
          .join('\n\n'),
        originalText: articles
          .map((a) => `${a.title}\n\n${a.rawText || ''}`)
          .join('\n\n'),
      },
    });

    if (written.variants.length === 0) {
      throw new BadRequestException(
        `The writer made no post: ${written.skipReason ?? 'it gave no reason. Try again.'}`,
      );
    }

    const draft = await this.contentRepository.createDraftWithVersions({
      trendId: trend.id,
      sourceType: 'TREND',
      written,
    });
    await this.prisma.trend.update({
      where: { id: trend.id },
      data: { status: 'PROCESSED' },
    });

    this.logger.log(
      `Generated ${written.variants.length} draft variants for trend ${trend.id}`,
    );
    this.eventEmitter.emit('draft.generated', { draftId: draft.id });
    return draft.id;
  }
}
