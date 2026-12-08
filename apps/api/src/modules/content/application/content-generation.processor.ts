import { Injectable, Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { ContentRepository } from '../infrastructure/content.repository';
import { SettingsCacheService } from '../../../common/cache/settings-cache.service';
import { QUEUES } from '../../../infrastructure/queue/queue.constants';
import { DraftWriterService } from './draft-writer.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const IST_OFFSET_MS = 330 * 60 * 1000;

export interface DailyDraftSlotItem {
  id: string;
  status: string;
  topicKey: string | null;
  impactScore: number;
}

export interface DailySlotDecision {
  allow: boolean;
  replaceDraftId?: string;
  reason:
    | 'within_quota'
    | 'replace_weaker_global'
    | 'replace_weaker_in_pillar'
    | 'tier1_overflow'
    | 'daily_cap_reached'
    | 'pillar_cap_reached';
}

/** Midnight of the current day in Asia/Kolkata (UTC+5:30), as a UTC Date. */
export function startOfIstDay(now = new Date()): Date {
  const istMs = now.getTime() + IST_OFFSET_MS;
  const startUtcMs = Math.floor(istMs / DAY_MS) * DAY_MS - IST_OFFSET_MS;
  return new Date(startUtcMs);
}

/**
 * Decides whether a new article draft should be generated under the daily
 * and per-pillar budgets. When a cap is full and a stronger article arrives,
 * it replaces the weakest unreviewed ("DRAFT") draft rather than dropping a gem.
 */
export function selectDailySlot(params: {
  impactScore: number;
  topicKey: string;
  todaysDrafts: DailyDraftSlotItem[];
  maxDaily: number;
  maxPerPillar: number;
  tier1OverrideScore: number;
}): DailySlotDecision {
  const {
    impactScore,
    topicKey,
    todaysDrafts,
    maxDaily,
    maxPerPillar,
    tier1OverrideScore,
  } = params;

  const active = todaysDrafts.filter(
    (d) => d.status !== 'REJECTED' && d.status !== 'ARCHIVED',
  );
  const activeInPillar = active.filter((d) => d.topicKey === topicKey);
  const pillarCounts = new Map<string, number>();
  for (const d of active) {
    if (d.topicKey) {
      pillarCounts.set(d.topicKey, (pillarCounts.get(d.topicKey) ?? 0) + 1);
    }
  }

  const pickWeakestUnreviewed = (pool: DailyDraftSlotItem[]) =>
    [...pool]
      .filter((d) => d.status === 'DRAFT')
      .sort((a, b) => {
        if (a.impactScore !== b.impactScore) {
          return a.impactScore - b.impactScore;
        }
        return (
          (pillarCounts.get(b.topicKey || '') ?? 0) -
          (pillarCounts.get(a.topicKey || '') ?? 0)
        );
      })[0];

  const isTier1 = impactScore >= tier1OverrideScore;
  const maxOverflowTotal =
    maxDaily > 0 ? maxDaily + 3 : Number.POSITIVE_INFINITY;
  const maxOverflowPillar =
    maxPerPillar > 0 ? maxPerPillar + 1 : Number.POSITIVE_INFINITY;

  // 1. Check pillar cap first so replacing in-pillar satisfies both budgets.
  if (maxPerPillar > 0 && activeInPillar.length >= maxPerPillar) {
    const weakestInPillar = pickWeakestUnreviewed(activeInPillar);
    if (weakestInPillar && impactScore > weakestInPillar.impactScore) {
      return {
        allow: true,
        replaceDraftId: weakestInPillar.id,
        reason: 'replace_weaker_in_pillar',
      };
    }
    if (
      isTier1 &&
      activeInPillar.length < maxOverflowPillar &&
      active.length < maxOverflowTotal
    ) {
      return { allow: true, reason: 'tier1_overflow' };
    }
    return { allow: false, reason: 'pillar_cap_reached' };
  }

  // 2. Check overall daily budget.
  if (maxDaily > 0 && active.length >= maxDaily) {
    const weakestGlobal = pickWeakestUnreviewed(active);
    if (weakestGlobal && impactScore > weakestGlobal.impactScore) {
      return {
        allow: true,
        replaceDraftId: weakestGlobal.id,
        reason: 'replace_weaker_global',
      };
    }
    if (isTier1 && active.length < maxOverflowTotal) {
      return { allow: true, reason: 'tier1_overflow' };
    }
    return { allow: false, reason: 'daily_cap_reached' };
  }

  return { allow: true, reason: 'within_quota' };
}

/**
 * The publisher a post should credit. Hunted articles all share the
 * "Ignova AI Hunter" source, so the hunter stores the publisher in `author`.
 */
export function publisherFor(article: {
  author?: string | null;
  externalUrl: string;
  source?: { name?: string | null } | null;
  isAiHunted: boolean;
}): string {
  let hostname: string | undefined;
  try {
    hostname = new URL(article.externalUrl).hostname.replace(/^www\./, '');
  } catch {
    hostname = undefined;
  }
  const name = article.isAiHunted ? article.author : article.source?.name;
  return name?.trim() || hostname || 'Industry Source';
}

@Injectable()
@Processor(QUEUES.GENERATION, {
  concurrency: 1,
  drainDelay: 30,
  stalledInterval: 300000,
  maxStalledCount: 1,
})
export class ContentGenerationProcessor extends WorkerHost {
  private readonly logger = new Logger(ContentGenerationProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly contentRepository: ContentRepository,
    private readonly draftWriter: DraftWriterService,
    private readonly eventEmitter: EventEmitter2,
    private readonly settingsCache: SettingsCacheService,
  ) {
    super();
  }

  async process(job: Job<{ articleId: string }>): Promise<void> {
    const { articleId } = job.data;
    this.logger.log(`Evaluating article ${articleId} for draft generation`);

    try {
      const article = await this.prisma.article.findUnique({
        where: { id: articleId },
        include: { analysis: true, source: true },
      });

      if (!article || !article.analysis) return;
      if (
        article.status === 'SEMANTIC_DUPLICATE' ||
        article.status === 'SKIPPED'
      ) {
        this.logger.log(
          `Skipping generation for ${article.status} article ${article.id}`,
        );
        return;
      }

      const threshold = parseFloat(
        await this.settingsCache.get('config.analysis_threshold', '8.2'),
      );
      const isAiHunted =
        article.source?.name === 'Ignova AI Hunter' ||
        article.source?.url?.includes('ignova-hunter');
      const hunterThreshold = parseFloat(
        await this.settingsCache.get('config.hunter_threshold', '7.8'),
      );
      const effectiveThreshold = isAiHunted ? hunterThreshold : threshold;

      if (article.analysis.impactScore < effectiveThreshold) {
        this.logger.log(
          `Article ${article.id} impact (${article.analysis.impactScore}) below threshold (${effectiveThreshold}).`,
        );
        return;
      }

      const autoGenEnabled = await this.settingsCache.get(
        'feature.auto_generation',
        'true',
      );
      if (autoGenEnabled === 'false') {
        this.logger.log('Auto generation feature flag is disabled.');
        return;
      }

      // Skip if this article already has an active draft (e.g. queue retry)
      if (this.prisma.contentDraft?.findFirst) {
        const existingDraft = await this.prisma.contentDraft.findFirst({
          where: {
            articleId: article.id,
            status: { notIn: ['REJECTED', 'ARCHIVED'] },
          },
          select: { id: true },
        });
        if (existingDraft) {
          this.logger.log(
            `Article ${article.id} already has active draft ${existingDraft.id}; skipped.`,
          );
          return;
        }
      }

      // A headline and a teaser are not enough to write from: the post
      // would be padded with guesses. Editors can still write one from the
      // article URL with Generate Custom.
      const minSourceChars = parseInt(
        await this.settingsCache.get('config.min_source_chars', '600'),
        10,
      );
      const sourceChars = (article.rawText || '').trim().length;
      if (sourceChars < minSourceChars) {
        this.logger.log(
          `Article ${article.id} has ${sourceChars} characters of text (minimum ${minSourceChars}); skipped.`,
        );
        await this.prisma.article.update({
          where: { id: article.id },
          data: { status: 'SKIPPED' },
        });
        return;
      }

      // Enforce daily & per-pillar budget with Top-N replacement so strong
      // late-arriving stories displace weaker unreviewed drafts instead of
      // being lost, while excess lower-scoring articles stay in Article Inbox.
      const targetTopic = article.topic || article.analysis.eventCategory;
      const [maxDailyStr, maxPillarStr, tier1Str] = await Promise.all([
        this.settingsCache.get('config.max_daily_article_drafts', '8'),
        this.settingsCache.get('config.max_daily_pillar_drafts', '3'),
        this.settingsCache.get('config.tier1_override_score', '9.0'),
      ]);
      const maxDaily = parseInt(maxDailyStr, 10);
      const maxPerPillar = parseInt(maxPillarStr, 10);
      const tier1OverrideScore = parseFloat(tier1Str);

      let replaceDraftId: string | undefined;
      if (this.prisma.contentDraft?.findMany) {
        const todaysRaw = await this.prisma.contentDraft.findMany({
          where: {
            sourceType: 'ARTICLE',
            createdAt: { gte: startOfIstDay() },
            status: { notIn: ['REJECTED', 'ARCHIVED'] },
          },
          select: {
            id: true,
            status: true,
            topicKey: true,
            article: {
              select: { analysis: { select: { impactScore: true } } },
            },
          },
        });
        const todaysDrafts: DailyDraftSlotItem[] = (todaysRaw || []).map(
          (d: any) => ({
            id: d.id,
            status: d.status,
            topicKey: d.topicKey,
            impactScore: d.article?.analysis?.impactScore ?? 0,
          }),
        );
        const decision = selectDailySlot({
          impactScore: article.analysis.impactScore,
          topicKey: targetTopic,
          todaysDrafts,
          maxDaily: Number.isNaN(maxDaily) ? 8 : maxDaily,
          maxPerPillar: Number.isNaN(maxPerPillar) ? 3 : maxPerPillar,
          tier1OverrideScore: Number.isNaN(tier1OverrideScore)
            ? 9.0
            : tier1OverrideScore,
        });

        if (!decision.allow) {
          this.logger.log(
            `Holding article ${article.id} (impact ${article.analysis.impactScore}, ${targetTopic}) in Article Inbox: ${decision.reason}.`,
          );
          return;
        }
        replaceDraftId = decision.replaceDraftId;
        if (replaceDraftId) {
          this.logger.log(
            `Article ${article.id} (${article.analysis.impactScore}) will replace weaker unreviewed draft ${replaceDraftId} (${decision.reason}).`,
          );
        }
      }

      // The hunter/crawler topic wins; the analysis category is the fallback.
      const written = await this.draftWriter.write({
        topicKey: targetTopic,
        sourceKind: 'news',
        runType: 'content-generation',
        contextId: article.id,
        material: {
          title: article.title,
          sourceName: publisherFor({ ...article, isAiHunted }),
          summary: article.analysis.summary,
          entities: article.analysis.entities,
          sourceText: article.rawText || '',
        },
      });

      if (written.variants.length === 0) {
        this.logger.warn(`No variants generated for article ${article.id}`);
        return;
      }

      const draft = await this.contentRepository.createDraftWithVersions({
        articleId: article.id,
        brandVoiceId: written.brandVoiceId,
        targetPlatform: 'LINKEDIN',
        sourceType: 'ARTICLE',
        topicKey: written.topicKey,
        versions: written.variants,
        promptKey: written.promptKey,
        promptVersion: written.promptVersion,
        sourceText: written.factText,
      });

      await this.prisma.article.update({
        where: { id: article.id },
        data: { status: 'CONTENT_GENERATED' },
      });

      // Only retire the displaced draft after the replacement draft saved safely.
      if (replaceDraftId && this.prisma.contentDraft?.update) {
        await this.prisma.contentDraft
          .update({
            where: { id: replaceDraftId },
            data: { status: 'ARCHIVED' },
          })
          .catch((err: any) =>
            this.logger.warn(
              `Could not archive displaced draft ${replaceDraftId}: ${err.message}`,
            ),
          );
      }

      this.logger.log(
        `Generated ${written.variants.length} ${written.topicKey} variants for article ${article.id}`,
      );
      this.eventEmitter.emit('draft.generated', { draftId: draft.id });
    } catch (error: any) {
      this.logger.error(
        `Failed to generate content for article ${articleId}: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }
}
