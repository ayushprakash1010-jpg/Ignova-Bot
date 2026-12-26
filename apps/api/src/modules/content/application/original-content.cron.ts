import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { SettingsCacheService } from '../../../common/cache/settings-cache.service';
import {
  DAY_MS,
  IST_TIME_ZONE,
  startOfIstDay,
} from '../../../common/utils/ist-time';
import { usesExternalCron } from '../../../common/utils/runtime-mode';
import { JobRunService } from '../../job-runs/application/job-run.service';
import { LlmService } from '../../llm/llm.service';
import { NoEvidenceError } from '../../llm/providers/gemini.provider';
import { ContentRepository } from '../infrastructure/content.repository';
import { ArticleTopic, PlaybookSubtopic, Prisma } from '@prisma/client';
import { IGNOVA_TOPICS } from '@ignova/shared-types';
import { DraftWriterService } from './draft-writer.service';
import { PLAYBOOK_CATALOG } from '../domain/playbook-catalog';

/** Never-used subtopics first, then the longest unused. */
const LEAST_RECENTLY_USED: Prisma.PlaybookSubtopicOrderByWithRelationInput[] = [
  { lastGeneratedAt: { sort: 'asc', nulls: 'first' } },
  { usageCount: 'asc' },
];

/** How far back to look when deciding which pillars are short of drafts. */
const COVERAGE_WINDOW_DAYS = 7;
const DEFAULT_PLAYBOOKS_PER_DAY = 2;
const DEFAULT_COOLDOWN_DAYS = 30;

export interface PlaybookRunResult {
  generated: number;
  topics: ArticleTopic[];
  errors: string[];
  [detail: string]: unknown;
}

/**
 * Writes the day's evergreen playbooks. News covers some pillars far more than
 * others, so playbooks go to the pillars with the fewest recent drafts.
 */
@Injectable()
export class OriginalContentCron {
  private readonly logger = new Logger(OriginalContentCron.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly llm: LlmService,
    private readonly draftWriter: DraftWriterService,
    private readonly contentRepository: ContentRepository,
    private readonly configService: ConfigService,
    private readonly settingsCache: SettingsCacheService,
    private readonly jobRuns: JobRunService,
  ) {}

  @Cron('0 9 * * *', { timeZone: IST_TIME_ZONE })
  async scheduledPlaybooks() {
    if (usesExternalCron(this.configService)) return;
    await this.jobRuns.run('playbooks', 'SCHEDULED', () =>
      this.generateDailyPlaybooks(),
    );
  }

  /**
   * Tops today's playbooks up to the daily target, each for a different pillar.
   * Running it twice in a day adds nothing once the target is met.
   *
   * A playbook that fails is reported in `errors` and one more pillar is tried.
   * Throws when nothing could be written at all.
   */
  async generateDailyPlaybooks(
    now: Date = new Date(),
  ): Promise<PlaybookRunResult> {
    const target = await this.numberSetting(
      'config.playbooks_per_day',
      DEFAULT_PLAYBOOKS_PER_DAY,
    );
    const today = await this.prisma.contentDraft.findMany({
      where: { sourceType: 'PLAYBOOK', createdAt: { gte: startOfIstDay(now) } },
      select: { topicKey: true },
    });
    const remaining = target - today.length;
    if (remaining <= 0) {
      this.logger.log(`Today's ${target} playbooks are already written.`);
      return { generated: 0, topics: [], errors: [] };
    }

    await this.ensureEveryPillarHasSubtopics();
    const coveredToday = new Set(today.map((draft) => draft.topicKey));
    const pillars = (await this.pillarsByCoverage(now)).filter(
      (topic) => !coveredToday.has(topic),
    );

    const topics: ArticleTopic[] = [];
    const errors: string[] = [];
    let found = false;
    for await (const subtopic of this.subtopicsToTry(pillars, now)) {
      if (topics.includes(subtopic.topic)) continue;
      found = true;
      try {
        await this.writePlaybook(subtopic);
        topics.push(subtopic.topic);
      } catch (e: any) {
        this.logger.error(
          `Playbook "${subtopic.title}" was not written: ${e.message}`,
          e.stack,
        );
        errors.push(`${IGNOVA_TOPICS[subtopic.topic].label}: ${e.message}`);
      }
      // One spare try, so a single dead end doesn't cost the day a playbook.
      if (topics.length === remaining || errors.length > 1) break;
    }

    if (!found) {
      throw new Error(
        'No active playbook subtopics. Reactivate some, or run prisma db seed.',
      );
    }
    if (topics.length === 0) {
      throw new Error(`No playbook was written. ${errors.join(' | ')}`);
    }
    this.logger.log(
      `Wrote ${topics.length} playbooks today: ${topics.join(', ')}`,
    );
    return { generated: topics.length, topics, errors };
  }

  private async writePlaybook(subtopic: PlaybookSubtopic): Promise<void> {
    this.logger.log(`Selected playbook [${subtopic.topic}]: ${subtopic.title}`);
    const research = await this.research(subtopic);

    const written = await this.draftWriter.write({
      topicKey: subtopic.topic,
      sourceKind: 'playbook',
      runType: 'playbook-generation',
      contextId: subtopic.id,
      temperature: 0.5,
      material: {
        title: subtopic.title,
        angle: subtopic.angle,
        targetAudience: subtopic.targetAudience || undefined,
        groundedResearch: research,
        originalText: research,
      },
    });
    if (written.variants.length === 0) {
      throw new Error(
        `The writer returned no posts${written.skipReason ? `: ${written.skipReason}` : ''}`,
      );
    }

    // Ensure matching ContentTopic entry exists for UI title display
    const topicRecord = await this.prisma.contentTopic.upsert({
      where: { id: subtopic.id },
      update: { name: subtopic.title },
      create: {
        id: subtopic.id,
        name: subtopic.title,
        isActive: true,
      },
    });

    await this.contentRepository.createDraftWithVersions({
      topicId: topicRecord.id,
      sourceType: 'PLAYBOOK',
      written,
    });

    await this.prisma.playbookSubtopic.update({
      where: { id: subtopic.id },
      data: {
        usageCount: { increment: 1 },
        lastGeneratedAt: new Date(),
      },
    });
    this.logger.log(
      `Wrote ${written.variants.length} variants for playbook: ${subtopic.title}`,
    );
  }

  /**
   * Real benchmarks from Google Search. When the search fails, the playbook is
   * dropped: without evidence the writer would fill the gap with guesses.
   */
  private async research(subtopic: PlaybookSubtopic): Promise<string> {
    const prompt = `Find 2 to 4 concrete, verified real-world manufacturing benchmarks or factory examples (Indian examples preferred) relevant to:
"${subtopic.title}" — ${subtopic.angle}.
Return concise bullet points. Each bullet gives the fact, the company or organisation, and the publisher or report it comes from. Only include facts found in search results; if you find none, say so.`;

    try {
      const { text, sources } = await this.llm.generateGroundedResearch(
        prompt,
        { temperature: 0.25 },
      );
      const sites = [...new Set(sources.map((s) => s.name).filter(Boolean))];
      return sites.length > 0
        ? `${text}\n\nFound on: ${sites.join(', ')}`
        : text;
    } catch (err) {
      if (err instanceof NoEvidenceError) {
        // Rest this subtopic, or it would be picked and fail again tomorrow.
        await this.prisma.playbookSubtopic.update({
          where: { id: subtopic.id },
          data: { lastGeneratedAt: new Date() },
        });
      }
      throw err;
    }
  }

  /**
   * Adds the catalog's subtopics for any pillar that has none in the
   * database, e.g. when the seed has not run since new pillars were added.
   * Pillars that have rows (even inactive ones) are left alone.
   */
  private async ensureEveryPillarHasSubtopics(): Promise<void> {
    const counts = await this.prisma.playbookSubtopic.groupBy({
      by: ['topic'],
      _count: { _all: true },
    });
    const covered = new Set(counts.map((row) => row.topic));
    const missing = PLAYBOOK_CATALOG.filter(
      (entry) => !covered.has(entry.topic),
    );
    if (missing.length === 0) return;

    const { count } = await this.prisma.playbookSubtopic.createMany({
      data: missing.map(({ topic, title, angle, targetAudience }) => ({
        topic,
        title,
        angle,
        targetAudience,
      })),
      skipDuplicates: true,
    });
    this.logger.log(
      `Added ${count} catalog playbook subtopics for pillars that had none.`,
    );
  }

  /**
   * One subtopic per pillar, in the given pillar order, skipping any used within
   * the cooldown. If that isn't enough, the least recently used one is reused.
   */
  private async *subtopicsToTry(
    pillars: ArticleTopic[],
    now: Date,
  ): AsyncGenerator<PlaybookSubtopic> {
    const cooldownDays = await this.numberSetting(
      'config.playbook_cooldown_days',
      DEFAULT_COOLDOWN_DAYS,
    );
    const cooldownDate = new Date(now.getTime() - cooldownDays * DAY_MS);

    for (const topic of pillars) {
      const subtopic = await this.prisma.playbookSubtopic.findFirst({
        where: {
          isActive: true,
          topic,
          OR: [
            { lastGeneratedAt: null },
            { lastGeneratedAt: { lte: cooldownDate } },
          ],
        },
        orderBy: LEAST_RECENTLY_USED,
      });
      if (subtopic) yield subtopic;
    }

    const reused = await this.prisma.playbookSubtopic.findFirst({
      where: { isActive: true, topic: { in: pillars } },
      orderBy: LEAST_RECENTLY_USED,
    });
    if (reused) yield reused;
  }

  /**
   * All pillars, those with the fewest drafts in the last week first, then the
   * one waiting longest. Rejected and archived drafts don't count.
   */
  private async pillarsByCoverage(now: Date): Promise<ArticleTopic[]> {
    const where: Prisma.ContentDraftWhereInput = {
      topicKey: { not: null },
      status: { notIn: ['REJECTED', 'ARCHIVED'] },
    };
    const [recent, latest] = await Promise.all([
      this.prisma.contentDraft.groupBy({
        by: ['topicKey'],
        where: {
          ...where,
          createdAt: {
            gte: new Date(now.getTime() - COVERAGE_WINDOW_DAYS * DAY_MS),
          },
        },
        _count: { _all: true },
      }),
      this.prisma.contentDraft.groupBy({
        by: ['topicKey'],
        where,
        _max: { createdAt: true },
      }),
    ]);
    const recentCount = new Map(
      recent.map((row) => [row.topicKey, row._count._all]),
    );
    const lastDraftAt = new Map(
      latest.map((row) => [row.topicKey, row._max.createdAt?.getTime() ?? 0]),
    );
    return Object.values(ArticleTopic).sort(
      (a, b) =>
        (recentCount.get(a) ?? 0) - (recentCount.get(b) ?? 0) ||
        (lastDraftAt.get(a) ?? 0) - (lastDraftAt.get(b) ?? 0),
    );
  }

  private async numberSetting(key: string, fallback: number): Promise<number> {
    const value = parseInt(
      await this.settingsCache.get(key, String(fallback)),
      10,
    );
    return Number.isNaN(value) ? fallback : value;
  }
}
