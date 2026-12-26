import { Injectable } from '@nestjs/common';
import {
  IGNOVA_TOPICS,
  IgnovaTopicKey,
  readPostQuality,
  TodayAnswer,
  TodayDraft,
} from '@ignova/shared-types';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { webBaseUrl } from '../../../common/utils/cover-url';
import { AnalyticsService } from '../../analytics/analytics.service';
import { postImageUrl } from '../domain/cover';
import { compareDrafts } from '../domain/draft-rank';

/** The best drafts of each topic, so rejecting one offers the next. */
const DRAFTS_PER_TOPIC = 3;
/** Newest pending drafts that are compared. */
const MAX_COMPARED = 500;
const MAX_SOURCES = 4;

/** Picks what an editor should look at today: a few drafts, not the whole queue. */
@Injectable()
export class TodayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly analytics: AnalyticsService,
  ) {}

  async getToday(now = new Date()): Promise<TodayAnswer> {
    const [coverage, best] = await Promise.all([
      this.analytics.getTopicCoverage(now),
      this.bestDrafts(now),
    ]);

    // A topic with a post in the queue can wait; otherwise the longest wait wins.
    const wait = (days: number | null) => days ?? Number.MAX_SAFE_INTEGER;
    const topics = [...coverage].sort(
      (a, b) =>
        Number(a.nextQueuedAt !== null) - Number(b.nextQueuedAt !== null) ||
        wait(b.daysSincePublished) - wait(a.daysSincePublished),
    );

    const ids: string[] = [];
    for (let round = 0; round < DRAFTS_PER_TOPIC; round++) {
      for (const { topic } of topics) {
        const id = best.get(topic)?.[round];
        if (id) ids.push(id);
      }
    }

    return {
      topics: topics.map(({ topic, daysSincePublished, nextQueuedAt }) => ({
        topic,
        daysSincePublished,
        nextQueuedAt,
      })),
      drafts: await this.load(ids),
    };
  }

  /** Draft ids per topic, best first. */
  private async bestDrafts(now: Date): Promise<Map<string, string[]>> {
    const drafts = await this.prisma.contentDraft.findMany({
      where: { status: 'DRAFT', versions: { some: {} } },
      orderBy: { createdAt: 'desc' },
      take: MAX_COMPARED,
      select: {
        id: true,
        topicKey: true,
        sourceType: true,
        createdAt: true,
        selectedVersionId: true,
        article: { select: { topic: true, publishedAt: true } },
        versions: {
          orderBy: { versionNumber: 'desc' },
          select: { id: true, scoreBreakdown: true },
        },
      },
    });

    const isNews = (type: string) => type !== 'PLAYBOOK' && type !== 'CUSTOM';
    const ranked = drafts
      .map((draft) => ({
        id: draft.id,
        topic: draft.topicKey ?? draft.article?.topic,
        createdAt: draft.createdAt,
        newsDate: isNews(draft.sourceType)
          ? (draft.article?.publishedAt ?? draft.createdAt)
          : null,
        quality: readPostQuality(versionToPost(draft)?.scoreBreakdown),
      }))
      .sort(compareDrafts(now));

    const byTopic = new Map<string, string[]>();
    for (const { id, topic } of ranked) {
      if (!topic || !(topic in IGNOVA_TOPICS)) continue;
      const ids = byTopic.get(topic) ?? [];
      if (ids.length < DRAFTS_PER_TOPIC) byTopic.set(topic, [...ids, id]);
    }
    return byTopic;
  }

  private async load(ids: string[]): Promise<TodayDraft[]> {
    const article = {
      select: {
        title: true,
        topic: true,
        externalUrl: true,
        publisher: true,
        publishedAt: true,
        source: { select: { name: true } },
      },
    } as const;
    const drafts = await this.prisma.contentDraft.findMany({
      where: { id: { in: ids } },
      include: {
        article,
        cluster: {
          select: { theme: true, articles: { ...article, take: MAX_SOURCES } },
        },
        trend: { select: { name: true } },
        topic: { select: { name: true } },
        versions: { orderBy: { versionNumber: 'desc' } },
      },
    });

    const baseUrl = webBaseUrl();
    return ids.flatMap((id) => {
      const draft = drafts.find((d) => d.id === id);
      const version = draft && versionToPost(draft);
      if (!version) return [];
      const topic = (draft.topicKey ?? draft.article?.topic) as IgnovaTopicKey;
      const articles = draft.article
        ? [draft.article]
        : (draft.cluster?.articles ?? []);
      return {
        id,
        topic,
        title:
          draft.article?.title ||
          draft.topic?.name ||
          draft.cluster?.theme ||
          draft.trend?.name ||
          IGNOVA_TOPICS[topic].label,
        sources: articles.map((a) => ({
          name: a.publisher || a.source.name,
          url: a.externalUrl,
        })),
        sourceType: draft.sourceType,
        createdAt: draft.createdAt.toISOString(),
        newsDate: draft.article?.publishedAt?.toISOString() ?? null,
        text: version.content,
        imageUrl: postImageUrl(draft, baseUrl),
        hasCarousel: draft.carouselPdfUrl !== null,
        scoreBreakdown: version.scoreBreakdown,
      };
    });
  }
}

/** The version the publisher sends. `versions` is newest first. */
function versionToPost<V extends { id: string }>(draft: {
  selectedVersionId: string | null;
  versions: V[];
}): V | undefined {
  return (
    draft.versions.find((v) => v.id === draft.selectedVersionId) ??
    draft.versions[0]
  );
}
