import { IGNOVA_TOPIC_KEYS } from '@ignova/shared-types';
import { SsrfGuardService } from '../../../common/security/ssrf-guard.service';
import { storyWindowDays } from './news-search';
import { RETIRED_SOURCES, SOURCE_CATALOG } from './source-catalog';

describe('source catalogue', () => {
  it('lists every name and address once', () => {
    const all = [...SOURCE_CATALOG, ...RETIRED_SOURCES];
    expect(new Set(all.map(({ name }) => name)).size).toBe(all.length);
    expect(new Set(all.map(({ url }) => url)).size).toBe(all.length);
  });

  it.each(IGNOVA_TOPIC_KEYS)('has at least two feeds for %s alone', (topic) => {
    const own = SOURCE_CATALOG.filter(
      ({ tags }) => tags.length === 1 && tags[0] === topic,
    );
    expect(own.length).toBeGreaterThanOrEqual(2);
  });

  it.each(SOURCE_CATALOG.map((source) => [source.name, source] as const))(
    '%s is a safe https address with topics and a score out of 10',
    (_name, { url, tags, trustScore }) => {
      expect(url).toMatch(/^https:\/\//);
      expect(() => new SsrfGuardService().assertSafeUrl(url)).not.toThrow();
      expect(tags.length).toBeGreaterThan(0);
      expect(trustScore).toBeGreaterThanOrEqual(1);
      expect(trustScore).toBeLessThanOrEqual(10);
    },
  );

  it('limits every Google News search to a window the crawler also accepts', () => {
    const searches = SOURCE_CATALOG.filter(({ url }) =>
      url.startsWith('https://news.google.com/'),
    );
    expect(searches.length).toBeGreaterThan(0);
    for (const { url, tags } of searches) {
      const query = new URL(url).searchParams.get('q')!;
      const days = Number(/^when:(\d+)d /.exec(query)?.[1]);
      expect(days).toBeGreaterThan(0);
      expect(days).toBeLessThanOrEqual(storyWindowDays(tags));
      expect(query.split(/\s+/).length).toBeLessThanOrEqual(30);
    }
  });

  it('gives a reason for every retired feed', () => {
    for (const { reason } of RETIRED_SOURCES) expect(reason).toMatch(/\.$/);
  });
});
