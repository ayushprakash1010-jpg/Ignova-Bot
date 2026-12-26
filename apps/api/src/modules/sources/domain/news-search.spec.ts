import { IGNOVA_TOPIC_KEYS } from '@ignova/shared-types';
import {
  HUNTER_SEARCHES,
  STORY_WINDOW_DAYS,
  googleNewsSearchUrl,
  parsePublishedAt,
  storyWindowDays,
} from './news-search';

describe('googleNewsSearchUrl', () => {
  it('puts the date filter first and searches the Indian edition', () => {
    const { searchParams } = new URL(
      googleNewsSearchUrl('("smart factory" OR IIoT) India', 21),
    );
    expect(searchParams.get('q')).toBe(
      'when:21d ("smart factory" OR IIoT) India',
    );
    expect(searchParams.get('ceid')).toBe('IN:en');
  });
});

describe('storyWindowDays', () => {
  it('uses the longest window among the topics', () => {
    expect(storyWindowDays(['MANUFACTURING_IN_INDIA'])).toBe(14);
    expect(storyWindowDays(['MANUFACTURING_IN_INDIA', 'SIX_SIGMA'])).toBe(60);
  });

  it('falls back to 21 days for a source without known topics', () => {
    expect(storyWindowDays()).toBe(21);
    expect(storyWindowDays(['SOMETHING_ELSE'])).toBe(21);
  });
});

describe('hunter searches', () => {
  it.each(IGNOVA_TOPIC_KEYS)('covers %s', (topic) => {
    expect(STORY_WINDOW_DAYS[topic]).toBeGreaterThan(0);
    // Google ignores the words after the first 30 or so.
    const words = `when:60d ${HUNTER_SEARCHES[topic]}`.split(/\s+/);
    expect(words.length).toBeLessThanOrEqual(30);
  });
});

describe('parsePublishedAt', () => {
  const now = new Date('2026-12-05T10:00:00Z');

  it('uses the feed date', () => {
    expect(
      parsePublishedAt('Thu, 03 Dec 2026 08:30:00 GMT', now).toISOString(),
    ).toBe('2026-12-03T08:30:00.000Z');
  });

  it.each([undefined, 'not a date', 'Mon, 01 Mar 2027 00:00:00 GMT'])(
    'falls back to now for %s',
    (value) => expect(parsePublishedAt(value, now)).toBe(now),
  );
});
