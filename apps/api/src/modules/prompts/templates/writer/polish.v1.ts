import { POST_LENGTH } from '@ignova/shared-types';
import { untrusted } from './source-block';

export interface PolishInput {
  /** Posts to edit, each with the problems the format check found. */
  posts: Array<{ content: string; issues: string[] }>;
}

/** Asks for one edit pass over the posts that failed the format check. */
export function polishV1({ posts }: PolishInput): string {
  return `Edit these LinkedIn posts for IGNOVA CONSULTING. Fix only the issues listed for each post. Keep its format, structure, angle and every correct fact.

Rules:
- If a number is listed as not in the source, remove it or say the point in words. Never add a number, name or fact.
- Keep the opening specific: a fact, a named plant or process, or a decision to make.
- ${POST_LENGTH.min} to ${POST_LENGTH.max.toLocaleString('en-US')} characters, in short paragraphs with a blank line between them.
- No markdown, no follow or like requests, no label lines such as "Takeaway:". Keep a "Source:" line if there is one, and 3 to 5 hashtags on the last line.

${posts
  .map(
    ({ content, issues }, i) => `Post ${i + 1}
Issues:
${issues.map((issue) => `- ${issue}`).join('\n')}
<post>
${untrusted(content, 6000)}
</post>`,
  )
  .join('\n\n')}

Return JSON with "posts": one object per post above, in the same order. Each has "post" (its number) and "content" (the complete edited text, without tags).`;
}
