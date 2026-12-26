import { Injectable } from '@nestjs/common';
import {
  ActivityPost,
  DailyActivity,
  IGNOVA_TOPIC_KEYS,
  IgnovaTopicKey,
  REJECT_REASON_KEYS,
  RejectReason,
} from '@ignova/shared-types';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { DAY_MS } from '../../../common/utils/ist-time';
import { AnalyticsService } from '../../analytics/analytics.service';
import { coverTitle } from '../../content/domain/cover';

const REJECTED_LOOKBACK_DAYS = 7;
const MAX_WEAK_SOURCES = 5;
/** Reasons that say something about the source rather than the writing. */
const SOURCE_REASONS: string[] = [
  'OFF_TOPIC',
  'OLD_NEWS',
] satisfies RejectReason[];

const WITH_TITLE = {
  include: {
    draft: {
      include: {
        article: { select: { title: true } },
        topic: { select: { name: true } },
        cluster: { select: { theme: true } },
        trend: { select: { name: true } },
      },
    },
  },
} as const;

/** Counts what happened lately, for the dashboard and the daily summary. */
@Injectable()
export class DailyActivityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly analytics: AnalyticsService,
  ) {}

  async getActivity(now = new Date()): Promise<DailyActivity> {
    const yesterday = new Date(now.getTime() - DAY_MS);
    const lastWeek = new Date(now.getTime() - REJECTED_LOOKBACK_DAYS * DAY_MS);

    const [
      published,
      queued,
      failedPosts,
      newDrafts,
      waiting,
      rejected,
      topics,
    ] = await Promise.all([
      this.prisma.scheduledPost.findMany({
        where: {
          status: 'PUBLISHED',
          OR: [
            { publishStartedAt: { gte: yesterday } },
            // Posts from before the start time was recorded.
            { publishStartedAt: null, scheduledFor: { gte: yesterday } },
          ],
        },
        orderBy: { scheduledFor: 'desc' },
        ...WITH_TITLE,
      }),
      this.prisma.scheduledPost.findMany({
        where: { status: 'QUEUED' },
        orderBy: { scheduledFor: 'asc' },
        ...WITH_TITLE,
      }),
      this.prisma.scheduledPost.count({ where: { status: 'FAILED' } }),
      this.prisma.contentDraft.groupBy({
        by: ['topicKey'],
        where: { createdAt: { gte: yesterday } },
        _count: { _all: true },
      }),
      this.prisma.contentDraft.count({ where: { status: 'DRAFT' } }),
      this.prisma.contentDraft.findMany({
        where: {
          status: 'REJECTED',
          rejectReason: { not: null },
          rejectedAt: { gte: lastWeek },
        },
        select: {
          rejectReason: true,
          article: {
            select: { publisher: true, source: { select: { name: true } } },
          },
        },
      }),
      this.analytics.getTopicCoverage(now),
    ]);

    const toPost = (post: (typeof published)[number]): ActivityPost => ({
      topic: post.draft.topicKey as IgnovaTopicKey | null,
      title: coverTitle(post.draft),
      at: (post.status === 'PUBLISHED'
        ? (post.publishStartedAt ?? post.scheduledFor)
        : post.scheduledFor
      ).toISOString(),
      isConfirmed: post.publishConfirmed !== false,
    });

    const reasons = countBy(rejected.map((draft) => draft.rejectReason));
    const sources = countBy(
      rejected
        .filter((draft) => SOURCE_REASONS.includes(draft.rejectReason ?? ''))
        .map(
          ({ article }) =>
            article && (article.publisher || article.source.name),
        ),
    );

    return {
      published: published.map(toPost),
      queued: queued.map(toPost),
      failedPosts,
      newDrafts: IGNOVA_TOPIC_KEYS.map((topic) => ({
        topic,
        count:
          newDrafts.find((row) => row.topicKey === topic)?._count._all ?? 0,
      })),
      waitingDrafts: waiting,
      topicsWithoutPost: topics
        .filter((topic) => topic.needsAttention)
        .map(({ topic }) => topic),
      rejectReasons: reasons.flatMap(([reason, count]) =>
        isRejectReason(reason) ? [{ reason, count }] : [],
      ),
      weakSources: sources
        .slice(0, MAX_WEAK_SOURCES)
        .map(([name, count]) => ({ name, count })),
    };
  }
}

const isRejectReason = (value: string): value is RejectReason =>
  (REJECT_REASON_KEYS as string[]).includes(value);

/** Each value with how often it appears, the most common first. */
function countBy(values: Array<string | null>): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const value of values) {
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
}
