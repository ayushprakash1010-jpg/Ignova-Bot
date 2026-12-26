import { ArticleTopic } from '@prisma/client';
import { PLAYBOOK_CATALOG } from './playbook-catalog';
import { extractCheckableNumbers } from './post-checks';
import { BANNED_PHRASES } from '../../prompts/templates/writer/writing-rules';

describe('PLAYBOOK_CATALOG', () => {
  it.each(Object.values(ArticleTopic))('has 12 subtopics for %s', (topic) => {
    expect(PLAYBOOK_CATALOG.filter((e) => e.topic === topic)).toHaveLength(12);
  });

  it('uses each (topic, title) once, and never reuses a previous title', () => {
    const keys = PLAYBOOK_CATALOG.map((e) => `${e.topic}::${e.title}`);
    const previous = PLAYBOOK_CATALOG.flatMap((e) =>
      (e.previousTitles || []).map((title) => `${e.topic}::${title}`),
    );

    expect(new Set(keys).size).toBe(keys.length);
    expect(previous.filter((key) => keys.includes(key))).toEqual([]);
  });

  it('fits the database columns', () => {
    for (const entry of PLAYBOOK_CATALOG) {
      expect(entry.title.length).toBeLessThanOrEqual(255);
      expect(entry.targetAudience.length).toBeLessThanOrEqual(255);
      expect(entry.angle.trim()).not.toBe('');
    }
  });

  // The writer treats the title and angle as source material, so any figure
  // in them would end up in posts as an unsourced statistic.
  it('contains no statistics in titles or angles', () => {
    const withFigures = PLAYBOOK_CATALOG.filter(
      (e) => extractCheckableNumbers(`${e.title}\n${e.angle}`).length > 0,
    ).map((e) => e.title);

    expect(withFigures).toEqual([]);
  });

  it('avoids the phrases the writer is told never to use', () => {
    const offending = PLAYBOOK_CATALOG.filter((e) =>
      BANNED_PHRASES.some((phrase) =>
        `${e.title} ${e.angle}`.toLowerCase().includes(phrase),
      ),
    ).map((e) => e.title);

    expect(offending).toEqual([]);
  });

  // Google News and Postgres both read these, so they stay simple: words and
  // quoted phrases joined by OR.
  it('has search terms both searches understand', () => {
    const term = String.raw`(?:"[^"()]+"|[\w.]+)`;
    const terms = new RegExp(`^${term}(?: OR ${term})+$`);
    const wrong = PLAYBOOK_CATALOG.filter((e) => !terms.test(e.search));

    expect(wrong.map((e) => e.search)).toEqual([]);
  });
});
