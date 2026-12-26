import { DailyActivity, IGNOVA_TOPIC_KEYS } from '@ignova/shared-types';
import { summarySubject, summaryText } from './summary-text';

const QUIET: DailyActivity = {
  published: [],
  queued: [],
  failedPosts: 0,
  newDrafts: IGNOVA_TOPIC_KEYS.map((topic) => ({ topic, count: 0 })),
  waitingDrafts: 0,
  topicsWithoutPost: [],
  rejectReasons: [],
  weakSources: [],
};
const queued = (title: string) => ({
  topic: 'SIX_SIGMA' as const,
  title,
  at: '2026-12-25T08:30:00.000Z',
  isConfirmed: true,
});
const input = (activity: Partial<DailyActivity>, problems: string[] = []) => ({
  activity: { ...QUIET, ...activity },
  problems,
  webUrl: 'https://web.test',
});

describe('summarySubject', () => {
  it.each([
    [input({ queued: [queued('A')] }), 'Ignova Bot: all is well'],
    [input({}), 'Ignova Bot: no post is queued'],
    [
      input({}, ['The feed crawl failed.']),
      'Ignova Bot: 1 thing needs attention',
    ],
    [
      input({ failedPosts: 3 }, ['The feed crawl failed.']),
      'Ignova Bot: 2 things need attention',
    ],
  ])('says what matters most (%#)', (summary, subject) => {
    expect(summarySubject(summary)).toBe(subject);
  });
});

describe('summaryText', () => {
  it('stays short on a quiet day and says what to do next', () => {
    expect(summaryText(input({}))).toBe(
      `NEEDS ATTENTION
Nothing. All background jobs ran.

POSTS
Nothing was published in the last 24 hours.
No post is queued. Pick one: https://web.test/dashboard/today

DRAFTS
0 written in the last 24 hours, 0 waiting for review.`,
    );
  });

  it('puts problems first and covers posts, drafts, gaps and rejections', () => {
    const text = summaryText(
      input(
        {
          published: [{ ...queued('Sent'), isConfirmed: false }],
          queued: ['A', 'B', 'C', 'D'].map(queued),
          failedPosts: 1,
          newDrafts: QUIET.newDrafts.map((row) =>
            row.topic === 'SIX_SIGMA' ? { ...row, count: 4 } : row,
          ),
          waitingDrafts: 11,
          topicsWithoutPost: ['BUILDING_LEADERS'],
          rejectReasons: [{ reason: 'OFF_TOPIC', count: 2 }],
          weakSources: [{ name: 'Mint', count: 2 }],
        },
        ['The news hunter failed on 25 Dec, 8:45 am IST.'],
      ),
    );

    expect(
      text.startsWith('NEEDS ATTENTION\n- 1 post failed to publish.'),
    ).toBe(true);
    expect(text).toContain('- The news hunter failed on 25 Dec, 8:45 am IST.');
    expect(text).toContain(
      '- 25 Dec, 2:00 pm IST: Sent (Six Sigma). Not confirmed yet, please check the LinkedIn page',
    );
    expect(text).toContain('Next in the queue (3 of 4):');
    expect(text).not.toContain(': D (');
    expect(text).toContain('4 written in the last 24 hours, 11 waiting');
    expect(text).toContain('None for ');
    expect(text).toContain('Off topic for IGNOVA 2');
    expect(text).toContain('Off topic or old news came from: Mint 2');
  });
});
