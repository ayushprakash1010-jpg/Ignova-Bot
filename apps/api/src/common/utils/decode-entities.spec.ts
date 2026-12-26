import { decodeEntities } from './decode-entities';

describe('decodeEntities', () => {
  it.each([
    ['a decimal code', 'India&#039;s plants', "India's plants"],
    ['a hex code', 'India&#x27;s plants', "India's plants"],
    ['a named code', 'Larsen &amp; Toubro', 'Larsen & Toubro'],
    ['a curly quote', 'India&rsquo;s plants', 'India’s plants'],
    ['a code that was encoded twice', 'India&amp;#039;s', "India's"],
    ['a non-breaking space', 'Plan&nbsp;A', 'Plan A'],
  ])('replaces %s', (_case, text, expected) => {
    expect(decodeEntities(text)).toBe(expected);
  });

  it.each(['AT&T and R&D', 'P&L; margins', 'Cpk < 1.33', 'a &copy b', ''])(
    'leaves "%s" as it is',
    (text) => {
      expect(decodeEntities(text)).toBe(text);
    },
  );
});
