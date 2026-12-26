import { TodayService } from './today.service';

const now = new Date('2026-12-26T06:00:00Z');

const coverage = (
  topic: string,
  daysSincePublished: number | null,
  nextQueuedAt: string | null = null,
) => ({ topic, daysSincePublished, nextQueuedAt });

const pending = (id: string, topicKey: string | null, score = 4) => ({
  id,
  topicKey,
  sourceType: 'ARTICLE',
  createdAt: now,
  selectedVersionId: `${id}-v1`,
  customImageUrl: null,
  coverHeadline: `Headline ${id}`,
  article: {
    title: `Title ${id}`,
    topic: 'SIX_SIGMA',
    externalUrl: 'https://news.example/a',
    publisher: 'Example News',
    publishedAt: now,
    source: { name: 'Google News' },
  },
  versions: [
    { id: `${id}-v2`, content: 'Not chosen', scoreBreakdown: null },
    {
      id: `${id}-v1`,
      content: `Text ${id}`,
      scoreBreakdown: {
        issues: [],
        review: {
          usefulness: score,
          specificity: score,
          viewpoint: score,
          fit: score,
          voice: score,
          comment: '',
        },
      },
    },
  ],
});

function setup(topics: unknown[], drafts: any[]) {
  const findMany = jest.fn(({ where }: any) =>
    Promise.resolve(
      where.id ? drafts.filter((d) => where.id.in.includes(d.id)) : drafts,
    ),
  );
  return new TodayService(
    { contentDraft: { findMany } } as any,
    { getTopicCoverage: jest.fn().mockResolvedValue(topics) } as any,
  );
}

describe('TodayService', () => {
  it('starts with the topic that has waited longest', async () => {
    const service = setup(
      [
        coverage('LEAN_MANUFACTURING', 2),
        coverage('INDUSTRY_4_0', null, '2026-12-28T04:00:00Z'),
        coverage('SIX_SIGMA', 9),
        coverage('BUILDING_LEADERS', null),
      ],
      [],
    );

    const { topics } = await service.getToday(now);

    expect(topics.map(({ topic }) => topic)).toEqual([
      'BUILDING_LEADERS',
      'SIX_SIGMA',
      'LEAN_MANUFACTURING',
      'INDUSTRY_4_0',
    ]);
  });

  it('gives the best draft of each topic, then the second best, up to three', async () => {
    const service = setup(
      [coverage('SIX_SIGMA', 9), coverage('LEAN_MANUFACTURING', 2)],
      [
        pending('s3', 'SIX_SIGMA', 3),
        pending('s5', 'SIX_SIGMA', 5),
        // An old draft without a topic of its own takes its article's.
        pending('s4', null, 4),
        pending('s2', 'SIX_SIGMA', 2),
        pending('l4', 'LEAN_MANUFACTURING', 4),
      ],
    );

    const { drafts } = await service.getToday(now);

    expect(drafts.map(({ id }) => id)).toEqual(['s5', 'l4', 's4', 's3']);
  });

  it('shows the text, the image and the source that are used', async () => {
    const service = setup(
      [coverage('SIX_SIGMA', 9)],
      [pending('s5', 'SIX_SIGMA', 5)],
    );

    const { drafts } = await service.getToday(now);

    expect(drafts[0]).toMatchObject({
      topic: 'SIX_SIGMA',
      title: 'Title s5',
      text: 'Text s5',
      sources: [{ name: 'Example News', url: 'https://news.example/a' }],
      newsDate: now.toISOString(),
    });
    expect(drafts[0].imageUrl).toContain('/api/og?');
    expect(drafts[0].imageUrl).toMatch(/^https:\/\//);
  });
});
