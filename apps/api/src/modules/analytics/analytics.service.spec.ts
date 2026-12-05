import { AnalyticsService } from './analytics.service';

const NOW = new Date('2026-12-05T06:00:00.000Z');
const daysFromNow = (days: number) =>
  new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000);

function setup(
  posts: Array<{ status: string; scheduledFor: Date; topicKey: string }>,
  draftCounts: Array<{ topicKey: string; status: string; count: number }>,
) {
  const prisma = {
    scheduledPost: {
      findMany: jest.fn().mockResolvedValue(
        posts.map(({ status, scheduledFor, topicKey }) => ({
          status,
          scheduledFor,
          draft: { topicKey },
        })),
      ),
    },
    contentDraft: {
      groupBy: jest.fn().mockResolvedValue(
        draftCounts.map(({ topicKey, status, count }) => ({
          topicKey,
          status,
          _count: { _all: count },
        })),
      ),
    },
  };
  return { service: new AnalyticsService(prisma as any), prisma };
}

describe('AnalyticsService.getTopicCoverage', () => {
  it('reports every pillar, flagging those with no post a week back or ahead', async () => {
    const { service } = setup(
      [
        // Lean: published 2 days ago. Fine.
        {
          status: 'PUBLISHED',
          scheduledFor: daysFromNow(-2),
          topicKey: 'LEAN_MANUFACTURING',
        },
        // Six Sigma: last post 10 days ago, but one is queued for tomorrow.
        {
          status: 'PUBLISHED',
          scheduledFor: daysFromNow(-10),
          topicKey: 'SIX_SIGMA',
        },
        {
          status: 'QUEUED',
          scheduledFor: daysFromNow(1),
          topicKey: 'SIX_SIGMA',
        },
        // IoT: last post 9 days ago, next one only in 12 days. Needs a post.
        {
          status: 'PUBLISHED',
          scheduledFor: daysFromNow(-9),
          topicKey: 'IOT_IMPLEMENTATION',
        },
        {
          status: 'QUEUED',
          scheduledFor: daysFromNow(12),
          topicKey: 'IOT_IMPLEMENTATION',
        },
      ],
      [
        { topicKey: 'IOT_IMPLEMENTATION', status: 'DRAFT', count: 4 },
        { topicKey: 'IOT_IMPLEMENTATION', status: 'APPROVED', count: 1 },
      ],
    );

    const coverage = await service.getTopicCoverage(NOW);
    const byTopic = Object.fromEntries(coverage.map((c) => [c.topic, c]));

    expect(coverage).toHaveLength(6);
    expect(byTopic.LEAN_MANUFACTURING).toMatchObject({
      daysSincePublished: 2,
      queued: 0,
      needsAttention: false,
    });
    expect(byTopic.SIX_SIGMA).toMatchObject({
      daysSincePublished: 10,
      queued: 1,
      nextQueuedAt: daysFromNow(1).toISOString(),
      needsAttention: false,
    });
    expect(byTopic.IOT_IMPLEMENTATION).toMatchObject({
      lastPublishedAt: daysFromNow(-9).toISOString(),
      daysSincePublished: 9,
      queued: 1,
      awaitingReview: 4,
      approved: 1,
      needsAttention: true,
    });
    // Nothing at all: needs attention, with nothing to report.
    expect(byTopic.BUILDING_LEADERS).toEqual({
      topic: 'BUILDING_LEADERS',
      lastPublishedAt: null,
      daysSincePublished: null,
      nextQueuedAt: null,
      queued: 0,
      awaitingReview: 0,
      approved: 0,
      needsAttention: true,
    });
  });

  it('uses the latest publish and the earliest queued post', async () => {
    const { service } = setup(
      [
        {
          status: 'PUBLISHED',
          scheduledFor: daysFromNow(-20),
          topicKey: 'INDUSTRY_4_0',
        },
        {
          status: 'PUBLISHED',
          scheduledFor: daysFromNow(-3),
          topicKey: 'INDUSTRY_4_0',
        },
        {
          status: 'QUEUED',
          scheduledFor: daysFromNow(5),
          topicKey: 'INDUSTRY_4_0',
        },
        {
          status: 'QUEUED',
          scheduledFor: daysFromNow(2),
          topicKey: 'INDUSTRY_4_0',
        },
      ],
      [],
    );

    const industry = (await service.getTopicCoverage(NOW)).find(
      (c) => c.topic === 'INDUSTRY_4_0',
    );

    expect(industry).toMatchObject({
      daysSincePublished: 3,
      nextQueuedAt: daysFromNow(2).toISOString(),
      queued: 2,
    });
  });

  it('only looks at queued posts and recent publishes', async () => {
    const { service, prisma } = setup([], []);

    await service.getTopicCoverage(NOW);

    const [{ where }] = prisma.scheduledPost.findMany.mock.calls[0];
    expect(where.OR).toEqual([
      { status: 'QUEUED' },
      { status: 'PUBLISHED', scheduledFor: { gte: daysFromNow(-60) } },
    ]);
  });
});
