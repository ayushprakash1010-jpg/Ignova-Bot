import { IGNOVA_TOPIC_KEYS } from '@ignova/shared-types';
import { DailyActivityService } from './daily-activity.service';

describe('DailyActivityService', () => {
  const now = new Date('2026-12-25T04:30:00Z');
  const post = (status: string, title: string, extra: object = {}) => ({
    status,
    scheduledFor: new Date('2026-12-25T08:30:00Z'),
    publishStartedAt: null,
    publishConfirmed: null,
    draft: { topicKey: 'SIX_SIGMA', coverHeadline: title },
    ...extra,
  });
  const rejected = (rejectReason: string, publisher: string | null) => ({
    rejectReason,
    article: { publisher, source: { name: 'Google News' } },
  });

  let prisma: any;
  let service: DailyActivityService;

  beforeEach(() => {
    prisma = {
      scheduledPost: {
        findMany: jest.fn(({ where }: any) =>
          Promise.resolve(
            where.status === 'QUEUED'
              ? [post('QUEUED', 'Next one')]
              : [
                  post('PUBLISHED', 'Sent', {
                    publishStartedAt: new Date('2026-12-24T08:31:00Z'),
                    publishConfirmed: false,
                  }),
                ],
          ),
        ),
        count: jest.fn().mockResolvedValue(2),
      },
      contentDraft: {
        groupBy: jest.fn().mockResolvedValue([
          { topicKey: 'SIX_SIGMA', _count: { _all: 3 } },
          { topicKey: null, _count: { _all: 1 } },
        ]),
        count: jest.fn().mockResolvedValue(9),
        findMany: jest
          .fn()
          .mockResolvedValue([
            rejected('WEAK_OPENING', 'ET Auto'),
            rejected('OFF_TOPIC', 'ET Auto'),
            rejected('OLD_NEWS', 'Mint'),
            rejected('OFF_TOPIC', 'Mint'),
            rejected('OFF_TOPIC', null),
            { rejectReason: 'OFF_TOPIC', article: null },
            rejected('SOMETHING_REMOVED_LATER', 'Mint'),
          ]),
      },
    };
    service = new DailyActivityService(prisma, {
      getTopicCoverage: jest.fn().mockResolvedValue([
        { topic: 'SIX_SIGMA', needsAttention: false },
        { topic: 'BUILDING_LEADERS', needsAttention: true },
      ]),
    } as any);
  });

  it('lists sent and queued posts with the time that counts', async () => {
    const activity = await service.getActivity(now);

    expect(activity.published).toEqual([
      {
        topic: 'SIX_SIGMA',
        title: 'Sent',
        at: '2026-12-24T08:31:00.000Z',
        isConfirmed: false,
      },
    ]);
    expect(activity.queued).toEqual([
      {
        topic: 'SIX_SIGMA',
        title: 'Next one',
        at: '2026-12-25T08:30:00.000Z',
        isConfirmed: true,
      },
    ]);
    expect(activity.failedPosts).toBe(2);
    expect(activity.topicsWithoutPost).toEqual(['BUILDING_LEADERS']);
  });

  it('counts new drafts for every topic, also those without any', async () => {
    const { newDrafts, waitingDrafts } = await service.getActivity(now);

    expect(newDrafts.map(({ topic }) => topic)).toEqual(IGNOVA_TOPIC_KEYS);
    expect(newDrafts.filter(({ count }) => count > 0)).toEqual([
      { topic: 'SIX_SIGMA', count: 3 },
    ]);
    expect(waitingDrafts).toBe(9);
    expect(prisma.contentDraft.groupBy.mock.calls[0][0].where).toEqual({
      createdAt: { gte: new Date('2026-12-24T04:30:00Z') },
    });
  });

  it('names the sources behind off-topic and old news only', async () => {
    const { rejectReasons, weakSources } = await service.getActivity(now);

    expect(rejectReasons).toEqual([
      { reason: 'OFF_TOPIC', count: 4 },
      { reason: 'WEAK_OPENING', count: 1 },
      { reason: 'OLD_NEWS', count: 1 },
    ]);
    expect(weakSources).toEqual([
      { name: 'Mint', count: 2 },
      { name: 'ET Auto', count: 1 },
      { name: 'Google News', count: 1 },
    ]);
  });
});
