/// <reference lib="es2022.intl" />
/**
 * Checks that a passage a model says it copied really is in the article, and
 * returns the article's own words.
 */

const MIN_CHARS = 40;
/** Longer than this and the page has no usable punctuation. */
const MAX_CHARS = 700;

const collapse = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Same length as its input, so positions found in it are valid in the article. */
const comparable = (text: string) =>
  text
    .replace(/[\u2018\u2019\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201F\u2033]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[A-Z]/g, (letter) => letter.toLowerCase());

const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });

/**
 * The full sentences of the article that hold the passage, or null when the
 * article doesn't contain it. Full sentences, because half of one can say the
 * opposite of the whole: "output rose 40%" from "claims that output rose 40%
 * were wrong".
 */
export function findExactPassage(
  passage: string,
  article: string,
): string | null {
  const text = collapse(article);
  const wanted = collapse(passage).replace(
    /^["'\u201C\u2018]+|["'\u201D\u2019]+$/g,
    '',
  );
  if (wanted.length < MIN_CHARS) return null;

  const start = comparable(text).indexOf(comparable(wanted));
  if (start === -1) return null;
  const end = start + wanted.length;

  const found = [...sentences.segment(text)]
    .filter(
      ({ index, segment }) => index < end && index + segment.length > start,
    )
    .map(({ segment }) => segment)
    .join('')
    .trim();
  return found.length <= MAX_CHARS ? found : null;
}
