import { POST_LENGTH, PostIssue } from '@ignova/shared-types';
import {
  BANNED_PHRASES,
  FOLLOW_REQUEST,
  GENERIC_OPENERS,
  LABEL_LINES,
  MARKDOWN_SYNTAX,
  TEMPLATE_LEAK_PATTERN,
  WORN_OPENERS,
} from '../../prompts/templates/writer/writing-rules';
import { isInternalSourceName } from '../../sources/domain/publisher';

/**
 * Rules a post can be checked against without AI. They say what is wrong, not
 * how good the post is: judging that is the reviewer's job
 * (DraftQualityService).
 */
export interface PostCheckContext {
  /** Everything the post was written from. Numbers that aren't in it are flagged. */
  sourceText?: string;
  /** First lines of other recent posts. */
  recentOpenings?: readonly string[];
}

/** Characters LinkedIn shows before "...see more". */
const FOLD = 210;
const LONGEST_LINE = 360;

/**
 * Matches a number with an optional currency prefix and unit suffix, e.g.
 * "45%", "₹2,000 crore", "US$ 1.2 billion", "3x", "1,00,000". Digits glued to
 * letters (hashtags like #Industry40, "5S", "FY2026") are not matched.
 */
const NUMBER_PATTERN =
  /(?<![\p{L}\d#.,])(?:(?<currency>₹|rs\.?|inr|us\$|\$|usd)\s?)?(?<digits>\d[\d,]*(?:\.\d+)?)(?:\s?(?<unit>%|per\s?cent|percent|crores?|cr\b|lakhs?|lacs?|million|mn\b|billion|bn\b|x\b))?(?![\p{L}\d])/giu;

/**
 * A before-and-after claim, e.g. "from 90 to 18 minutes". On its own a time is
 * often advice ("spend 10 minutes at the machine"); as a change it is a result.
 */
const CHANGE_PATTERN =
  /\bfrom\s+(?<before>\d[\d,]*(?:\.\d+)?)(?:[\s-]?[a-z]+)?\s+to\s+(?<after>\d[\d,]*(?:\.\d+)?)[\s-]?(?<unit>seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|months?)\b/giu;

function normalizeNumber(raw: string): string | null {
  const value = Number.parseFloat(raw.replace(/,/g, ''));
  return Number.isFinite(value) ? String(value) : null;
}

/**
 * Numbers in a post that a reader would treat as facts: percentages, money,
 * crore/lakh/million/billion amounts, multipliers, times that changed, and any
 * figure of 100 or more that is not a year. Small counts ("3 steps") are ignored.
 */
export function extractCheckableNumbers(
  text: string,
): Array<{ label: string; value: string }> {
  const found: Array<{ label: string; value: string }> = [];
  for (const match of (text || '').matchAll(NUMBER_PATTERN)) {
    const { currency, digits, unit } = match.groups ?? {};
    const value = digits ? normalizeNumber(digits) : null;
    if (value === null) continue;
    const numeric = Number(value);
    const isYear = !currency && !unit && numeric >= 1900 && numeric <= 2100;
    const checkable = Boolean(currency || unit) || (numeric >= 100 && !isYear);
    if (checkable) {
      found.push({ label: match[0].trim().replace(/,+$/, ''), value });
    }
  }
  for (const { groups } of (text || '').matchAll(CHANGE_PATTERN)) {
    const { before, after, unit } = groups ?? {};
    for (const digits of [before, after]) {
      const value = normalizeNumber(digits);
      if (value !== null && !found.some((number) => number.value === value)) {
        found.push({ label: `${digits} ${unit}`, value });
      }
    }
  }
  return found;
}

/** Every number in a text, written the same way: "1,00,000" gives "100000". */
export function numberValues(text: string): Set<string> {
  const values = new Set<string>();
  for (const match of (text || '').matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const value = normalizeNumber(match[0]);
    if (value !== null) values.add(value);
  }
  return values;
}

/** Labels of checkable numbers in the post whose value never appears in the source. */
export function findUnsupportedNumbers(post: string, source: string): string[] {
  const sourceValues = numberValues(source);
  const unsupported = extractCheckableNumbers(post)
    .filter(({ value }) => !sourceValues.has(value))
    .map(({ label }) => label);
  return [...new Set(unsupported)];
}

/** First non-empty line of a post, cut to a prompt-friendly length. */
export function openingLine(post: string, maxLength = 200): string {
  const first =
    (post || '')
      .split('\n')
      .map((line) => line.trim())
      .find(Boolean) ?? '';
  return first.length > maxLength ? `${first.slice(0, maxLength - 1)}…` : first;
}

/** True when two opening lines would read as the same post in someone's feed. */
export function soundsAlike(a: string, b: string): boolean {
  const words = (line: string) =>
    line.toLowerCase().match(/[\p{L}\d]+/gu) ?? ([] as string[]);
  const first = words(a);
  const second = words(b);
  if (first.length < 3 || second.length < 3) return false;

  // "Plant leaders often assume..." and "Plant leaders often treat..."
  const start = (list: string[]) => list.slice(0, 3).join(' ');
  if (start(first) === start(second)) return true;

  const mainWords = (list: string[]) =>
    new Set(list.filter((w) => w.length > 3));
  const setA = mainWords(first);
  const setB = mainWords(second);
  const shared = [...setA].filter((word) => setB.has(word)).length;
  const all = setA.size + setB.size - shared;
  return all > 0 && shared / all >= 0.6;
}

const list = (items: string[]) => items.join(', ');

/** Everything the rules find wrong with a post, the serious problems first. */
export function checkPost(
  content: string,
  { sourceText, recentOpenings = [] }: PostCheckContext = {},
): PostIssue[] {
  const text = (content || '').trim();
  const fixes: string[] = [];
  const suggestions: string[] = [];

  // Facts
  const numbers = [
    ...new Set(extractCheckableNumbers(text).map(({ label }) => label)),
  ];
  if (sourceText?.trim()) {
    const unsupported = findUnsupportedNumbers(text, sourceText);
    if (unsupported.length > 0) {
      fixes.push(
        `Not in the source, so check or remove: ${list(unsupported)}.`,
      );
    }
  } else if (numbers.length > 0) {
    suggestions.push(
      `No source is saved for this draft, so check these numbers yourself: ${list(numbers)}.`,
    );
  }
  const credited = /^\s*source:\s*(.+)$/im.exec(text)?.[1].trim();
  if (credited && isInternalSourceName(credited)) {
    fixes.push(
      `"Source: ${credited}" is one of our feed names. Credit the publisher.`,
    );
  }

  // Opening
  const firstLine = text.split('\n')[0].trim();
  if (recentOpenings.some((other) => soundsAlike(firstLine, other))) {
    fixes.push('Opens almost like another recent post. Start differently.');
  }
  if (GENERIC_OPENERS.test(firstLine) || WORN_OPENERS.test(firstLine)) {
    suggestions.push(
      'The opening is one every page uses. Start with a number, a named plant or a decision.',
    );
  }
  if (firstLine.endsWith('?')) {
    suggestions.push('Open with a fact or a point of view, not a question.');
  }
  if (firstLine.length > FOLD) {
    suggestions.push('The first line runs past "...see more". Shorten it.');
  }

  // Wording
  if (TEMPLATE_LEAK_PATTERN.test(text)) {
    fixes.push('Contains our own writing instructions. Remove those labels.');
  }
  if (MARKDOWN_SYNTAX.test(text)) {
    fixes.push(
      'LinkedIn shows markdown as raw symbols. Remove the ** and # marks.',
    );
  }
  if (LABEL_LINES.test(text)) {
    suggestions.push(
      'Drop label lines such as "The move:" or "Takeaway:". Say it in a sentence.',
    );
  }
  const lower = text.toLowerCase();
  const cliches = BANNED_PHRASES.filter((phrase) => lower.includes(phrase));
  if (cliches.length > 0) {
    suggestions.push(`Reads like generic AI copy: ${list(cliches)}.`);
  }
  if (FOLLOW_REQUEST.test(text)) {
    suggestions.push(
      'Remove the follow or repost request. The page already has a Follow button.',
    );
  }

  // Shape
  if (text.length > POST_LENGTH.limit) {
    fixes.push(
      `${text.length} characters is over LinkedIn's limit of ${POST_LENGTH.limit}.`,
    );
  } else if (text.length > POST_LENGTH.max) {
    suggestions.push(
      `${text.length} characters is long for a phone. Aim for ${POST_LENGTH.min} to ${POST_LENGTH.max}.`,
    );
  } else if (text.length < POST_LENGTH.min) {
    suggestions.push(
      `${text.length} characters is short. Aim for ${POST_LENGTH.min} to ${POST_LENGTH.max}.`,
    );
  }
  const hasLongLine = text
    .split('\n')
    .some((line) => line.trim().length > LONGEST_LINE);
  if (hasLongLine) {
    suggestions.push(
      'Split the long paragraph into one or two sentences each.',
    );
  } else if (text.split(/\n\s*\n/).filter(Boolean).length < 3) {
    suggestions.push('Put blank lines between the paragraphs.');
  }
  const hashtags = text.match(/#[\p{L}\d_]+/gu) ?? [];
  if (hashtags.length < 3 || hashtags.length > 5) {
    suggestions.push(`Use 3 to 5 hashtags (now ${hashtags.length}).`);
  }

  return [
    ...fixes.map((message) => ({ level: 'fix' as const, message })),
    ...suggestions.map((message) => ({ level: 'suggest' as const, message })),
  ];
}

export function countFixes(issues: readonly PostIssue[]): number {
  return issues.filter((issue) => issue.level === 'fix').length;
}
