import { InfographicContent } from '@ignova/shared-types';
import {
  extractCheckableNumbers,
  findUnsupportedNumbers,
  numberValues,
} from './post-checks';

const MAX_STATS = 4;
const MAX_POINTS = 3;

/** Different figures in a text that could stand on an infographic. */
export function countFigures(text: string): number {
  return new Set(extractCheckableNumbers(text).map(({ value }) => value)).size;
}

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * Keeps only what the source backs up. The model is told to copy figures, but
 * telling isn't checking: a figure that isn't in the source is dropped, and so
 * is any sentence that uses one.
 */
export function keepSourcedContent(
  { headline, stats, points, takeaway }: Omit<InfographicContent, 'source'>,
  sourceText: string,
): Omit<InfographicContent, 'source'> {
  const inSource = numberValues(sourceText);
  const isBacked = (text: string) =>
    findUnsupportedNumbers(text, sourceText).length === 0;
  // The big figures are held to more than the text: "5 plants" must match too.
  const isFigure = (value: string) => {
    const numbers = [...numberValues(value)];
    return numbers.length > 0 && numbers.every((n) => inSource.has(n));
  };

  return {
    headline: isBacked(headline) ? tidy(headline) : '',
    stats: stats
      .map(({ value, label }) => ({ value: tidy(value), label: tidy(label) }))
      .filter(({ value, label }) => label && isFigure(value) && isBacked(label))
      .slice(0, MAX_STATS),
    points: points
      .map(({ title, detail }) => ({
        title: tidy(title),
        detail: tidy(detail),
      }))
      .filter(({ title, detail }) => title && isBacked(`${title} ${detail}`))
      .slice(0, MAX_POINTS),
    takeaway: isBacked(takeaway) ? tidy(takeaway) : '',
  };
}
