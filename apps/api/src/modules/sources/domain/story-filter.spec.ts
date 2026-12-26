import { DAY_MS } from '../../../common/utils/ist-time';
import { isBlockedPublisher, isTooOld, isWorthReading } from './story-filter';

const now = new Date('2026-12-25T06:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS);

describe('isWorthReading', () => {
  const story = {
    title: 'Plant cuts changeover time by half',
    url: 'https://www.industryweek.com/story',
    publishedAt: daysAgo(3),
  };

  it('accepts a recent story, and one without a date', () => {
    expect(isWorthReading(story, 14, now)).toBe(true);
    expect(isWorthReading({ ...story, publishedAt: undefined }, 14, now)).toBe(
      true,
    );
  });

  it('rejects stories older than the window', () => {
    const old = { ...story, publishedAt: daysAgo(15) };
    expect(isWorthReading(old, 14, now)).toBe(false);
    expect(isWorthReading(old, 60, now)).toBe(true);
  });

  it.each([
    'Smart Factory Market Size to Reach USD 200 Billion by 2033',
    'Predictive Maintenance Market to Grow at 28% CAGR',
    'Industrial Robotics Market Report 2026',
  ])('rejects the market report "%s"', (title) => {
    expect(isWorthReading({ ...story, title }, 14, now)).toBe(false);
  });

  it.each([
    'Plant enters the European market with a new line',
    'How a tier-2 supplier won market share by cutting PPM',
    'Domestic market demand lifts Pune plant to three shifts',
  ])('keeps the plant story "%s"', (title) => {
    expect(isWorthReading({ ...story, title }, 14, now)).toBe(true);
  });

  it('rejects videos and picture galleries', () => {
    const url = 'https://economictimes.indiatimes.com/industry/videoshow/1.cms';
    expect(isWorthReading({ ...story, url }, 14, now)).toBe(false);
  });

  it('rejects a blocked site by its own link or the publisher the feed names', () => {
    expect(
      isWorthReading({ ...story, url: 'https://www.openpr.com/1' }, 14, now),
    ).toBe(false);
    expect(
      isWorthReading(
        {
          ...story,
          url: 'https://news.google.com/rss/articles/x',
          publisherUrl: 'https://www.imarcgroup.com',
        },
        14,
        now,
      ),
    ).toBe(false);
  });
});

describe('isBlockedPublisher', () => {
  it('matches the site and its subdomains, not look-alikes', () => {
    expect(isBlockedPublisher('https://tech.einnews.com/a')).toBe(true);
    expect(isBlockedPublisher('https://noteinnews.com/a')).toBe(false);
    expect(isBlockedPublisher(undefined)).toBe(false);
    expect(isBlockedPublisher('not a url')).toBe(false);
  });
});

describe('isTooOld', () => {
  it('does not reject a missing or unreadable date', () => {
    expect(isTooOld(null, 14, now)).toBe(false);
    expect(isTooOld(new Date('nonsense'), 14, now)).toBe(false);
  });
});
