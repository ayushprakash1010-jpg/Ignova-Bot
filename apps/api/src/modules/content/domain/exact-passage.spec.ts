import { findExactPassage } from './exact-passage';

const ARTICLE = `Pune, 3 March – The company’s press shop cut die changeover from 90 to 18 minutes.
It did this without new machines.  “Operators redesigned the trolley,” said the plant head.

Analysts say claims that output rose 40% at the site were wrong. Rs. 500 crore was invested in 2024.`;

describe('findExactPassage', () => {
  it('finds a copied passage despite other quotes, dashes, case and line breaks', () => {
    expect(
      findExactPassage(
        `"The company's press shop cut die changeover from 90 to 18 minutes. It did this without new machines."`,
        ARTICLE,
      ),
    ).toBe(
      'Pune, 3 March – The company’s press shop cut die changeover from 90 to 18 minutes. It did this without new machines.',
    );
  });

  it('returns whole sentences, so a fragment cannot change the meaning', () => {
    expect(
      findExactPassage('that output rose 40% at the site were wrong', ARTICLE),
    ).toBe('Analysts say claims that output rose 40% at the site were wrong.');
  });

  it.each([
    [
      'a changed number',
      "The company's press shop cut die changeover from 90 to 8 minutes.",
    ],
    [
      'a paraphrase',
      'The press shop of the company reduced its die changeover to 18 minutes.',
    ],
    [
      'two sentences joined over a gap',
      'It did this without new machines. Analysts say claims that output rose',
    ],
    ['a passage too short to judge', 'without new machines'],
    ['nothing', ''],
  ])('rejects %s', (_case, passage) => {
    expect(findExactPassage(passage, ARTICLE)).toBeNull();
  });

  it('rejects text without usable sentences', () => {
    const table = 'Line output scrap '.repeat(100);
    expect(findExactPassage(table.slice(0, 80), table)).toBeNull();
  });
});
