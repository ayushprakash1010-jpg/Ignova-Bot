import { decodeHTMLStrict } from 'entities';

/** Some feeds encode twice, so that "&amp;#039;" stands for an apostrophe. */
const MAX_PASSES = 3;

/**
 * Turns HTML codes such as `&#039;` and `&amp;` into the characters they stand
 * for. The result is plain text: escape it again before putting it into HTML.
 */
export function decodeEntities(text: string): string {
  let decoded = text;
  for (let pass = 0; pass < MAX_PASSES && decoded.includes('&'); pass++) {
    const next = decodeHTMLStrict(decoded);
    if (next === decoded) break;
    decoded = next;
  }
  // A non-breaking space looks like a space but matches none.
  return decoded.replace(/\u00a0/g, ' ');
}
