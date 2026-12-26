import { sanitizeForPrompt } from '../../../../common/utils/prompt-sanitizer';
import type { TopicWriterInput } from './topic-writer.v1';
import type { WriterSourceKind } from './post-formats';

/** Source text and block tags shared by the writer, rewrite and review prompts. */

export const DEFAULT_AUDIENCE =
  'Plant Heads, COOs, VPs of Manufacturing, Quality and Operational Excellence leaders, and HR/L&D heads in Indian manufacturing';

export const SOURCE_DESCRIPTIONS: Record<WriterSourceKind, string> = {
  news: 'a news article',
  cluster: 'several related news articles about the same story',
  trend: 'several news signals that point to the same trend',
  playbook:
    'research notes for an evergreen playbook post (there is no news article)',
  custom: 'notes and an optional source article provided by the IGNOVA team',
};

/** Sanitises untrusted text and removes any tag that could close a prompt block. */
export function untrusted(text: unknown, maxLength: number): string {
  if (typeof text !== 'string' || !text.trim()) return '';
  return sanitizeForPrompt(text, maxLength).replace(
    /<\/?\s*(source|example|post)\b[^>]*>/gi,
    '',
  );
}

function formatEntities(entities: unknown): string {
  if (!entities || typeof entities !== 'object') return '';
  return Object.entries(entities as Record<string, unknown>)
    .filter(([, values]) => Array.isArray(values) && values.length > 0)
    .map(([key, values]) => `${key}: ${(values as unknown[]).join(', ')}`)
    .join('; ');
}

/** The source material as it appears inside the <source> tags. */
export function renderSourceMaterial(input: TopicWriterInput): string {
  const entities = formatEntities(input.entities);
  const lines = [
    input.title && `Title: ${untrusted(input.title, 300)}`,
    input.sourceName && `Publisher: ${untrusted(input.sourceName, 200)}`,
    input.angle && `Playbook angle: ${untrusted(input.angle, 600)}`,
    input.summary && `Summary:\n${untrusted(input.summary, 2500)}`,
    entities && `Key entities: ${untrusted(entities, 800)}`,
    input.groundedResearch &&
      `Research notes:\n${untrusted(input.groundedResearch, 3000)}`,
    input.sourceText && `Text:\n${untrusted(input.sourceText, 6000)}`,
  ].filter(Boolean);
  return (
    lines.join('\n\n') ||
    'No source text was provided. Write from the topic brief only, without any specific facts or numbers.'
  );
}
