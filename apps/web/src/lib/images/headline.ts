/**
 * Fits a headline into a box by shrinking the text, so no word is ever cut.
 * The image renderer can't measure text for us, so the widths come from the
 * font file itself.
 */

/** Letter widths of Inter ExtraBold, as a share of the font size. */
const WIDTHS: ReadonlyArray<readonly [letters: string, width: number]> = [
  [" \u00a0", 0.22],
  ["Iijl", 0.29],
  [".,:;!'’‘·", 0.36],
  ["()[]/frt1", 0.43],
  ["-–", 0.5],
  ['Lsz?"“”₹*EFJacekx7', 0.6],
  ["bdghnopquvy#£$S2356890", 0.66],
  ["BPRTZ&+=4€", 0.69],
  ["CDGHKNUXY", 0.76],
  ["AOQV", 0.78],
  ["mwM", 0.94],
];
/** W, % and — are this wide, and so are most letters outside the Latin alphabet. */
const WIDEST = 1.06;
const WIDTH_OF = new Map(
  WIDTHS.flatMap(([letters, width]) =>
    Array.from(letters, (letter) => [letter, width] as const),
  ),
);

/** Headlines are set this tight, like the ones on ignovaconsulting.com. */
export const HEADLINE_SPACING_EM = -0.03;
export const HEADLINE_LINE_HEIGHT = 1.1;

export interface HeadlineBox {
  width: number;
  height: number;
  maxSize: number;
}

export interface HeadlineLine {
  text: string;
  /** Drawn in orange. */
  accent: boolean;
}

export interface FittedHeadline {
  size: number;
  lines: HeadlineLine[];
}

/** Width of one line, as a multiple of the font size. */
export function textWidth(text: string): number {
  return Array.from(text).reduce(
    (sum, letter) =>
      sum + (WIDTH_OF.get(letter) ?? WIDEST) + HEADLINE_SPACING_EM,
    0,
  );
}

/** Tidies a title for a cover. */
export function cleanHeadline(title: string): string {
  return (
    title
      .replace(/\p{Extended_Pictographic}|\u{fe0f}/gu, "")
      .replace(/\s+/g, " ")
      .trim()
      // Some feeds cut long titles in the middle of a word: "Maruti gets inv..".
      .replace(/ \S*[^. ]\.\.$/, "")
      .replace(/ ?(\.{3,}|…)$/, "")
      .replace(/\b(Rs|INR)\.? ?(?=\d)/gi, "₹")
      // Keep a figure and its unit on one line.
      .replace(/(\d) (crore|lakh|million|billion|percent)\b/gi, "$1\u00a0$2")
      .replace(/\bIndustry 4\.0\b/gi, (name) => name.replace(" ", "\u00a0"))
  );
}

/**
 * Splits at the pause nearest the middle ("₹900 crore plant. Who runs the
 * second shift?"), so the orange part says something on its own.
 */
function splitAtPause(headline: string): [string, string?] {
  const middle = headline.length / 2;
  const pauses = [...headline.matchAll(/(?<=[\p{L}\d%)]{2}[.?!:;,]|[–—]) /gu)]
    .map((match) => match.index)
    .filter((at) => {
      // A comma near either end is usually part of a list.
      const shortest = headline[at - 1] === "," ? 0.25 : 0.12;
      return Math.min(at, headline.length - at) >= headline.length * shortest;
    });
  if (pauses.length === 0) return [headline];

  const at = pauses.reduce((best, pause) =>
    Math.abs(pause - middle) < Math.abs(best - middle) ? pause : best,
  );
  return [headline.slice(0, at), headline.slice(at + 1)];
}

function wrap(text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const longer = line ? `${line} ${word}` : word;
    if (line && textWidth(longer) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }
  return [...lines, line];
}

/** Running text is set in a lighter weight, so its letters are this much narrower. */
const MEDIUM_WEIGHT = 0.95;

/** Lines that a running text needs at a given size. */
export function countLines(text: string, size: number, width: number): number {
  return wrap(text, width / (size * MEDIUM_WEIGHT)).length;
}

/** Lines of similar length, so the last word doesn't stand alone. */
function wrapEvenly(text: string, maxWidth: number): string[] {
  let lines = wrap(text, maxWidth);
  for (let width = maxWidth * 0.95; width > maxWidth / 2; width *= 0.95) {
    const narrower = wrap(text, width);
    if (
      narrower.length > lines.length ||
      narrower.some((line) => textWidth(line) > width)
    ) {
      break;
    }
    lines = narrower;
  }
  return lines;
}

/** The largest text size at which the whole headline fits. */
export function fitHeadline(
  headline: string,
  box: HeadlineBox,
): FittedHeadline {
  const [opening, ending] = splitAtPause(headline);

  for (let size = box.maxSize; ; size -= 2) {
    const maxWidth = box.width / size;
    const first = wrapEvenly(opening, maxWidth);
    const second = ending ? wrapEvenly(ending, maxWidth) : [];
    const lines = [...first, ...second];

    const fits =
      lines.length * size * HEADLINE_LINE_HEIGHT <= box.height &&
      lines.every((line) => textWidth(line) <= maxWidth);
    if (!fits && size > 20) continue;

    // Without a pause, the second half of the lines is orange.
    const accentFrom = ending ? first.length : Math.ceil(lines.length / 2);
    return {
      size,
      lines: lines.map((text, i) => ({ text, accent: i >= accentFrom })),
    };
  }
}
