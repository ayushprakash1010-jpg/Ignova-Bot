import { Injectable } from '@nestjs/common';
import { QualityScoreBreakdown } from '@ignova/shared-types';
import {
  BANNED_PHRASES,
  FOLLOW_REQUEST,
  GENERIC_OPENERS,
  MARKDOWN_SYNTAX,
  TAKEAWAY_QUESTION_PATTERN,
  TEMPLATE_LEAK_PATTERN,
} from '../../prompts/templates/writer/writing-rules';

export interface QualityScoreOptions {
  /**
   * The material the post was written from (article text, summary, research
   * notes). When given, numbers in the post that are not in it are flagged.
   */
  sourceText?: string;
}

/**
 * Matches a number with an optional currency prefix and unit suffix, e.g.
 * "45%", "₹2,000 crore", "US$ 1.2 billion", "3x", "1,00,000". Digits glued to
 * letters (hashtags like #Industry40, "5S", "FY2026") are not matched.
 */
const NUMBER_PATTERN =
  /(?<![\p{L}\d#.,])(?:(?<currency>₹|rs\.?|inr|us\$|\$|usd)\s?)?(?<digits>\d[\d,]*(?:\.\d+)?)(?:\s?(?<unit>%|per\s?cent|percent|crores?|cr\b|lakhs?|lacs?|million|mn\b|billion|bn\b|x\b))?(?![\p{L}\d])/giu;

/** Named methods, metrics and shop-floor specifics that make a post concrete. */
const CONCRETE_TERMS =
  /\b(?:OEE|SMED|TPM|DMAIC|Cpk|Cp|DPMO|MTBF|MTTR|SPC|MSA|Gauge R&R|PPAP|APQP|FMEA|Gemba|kaizen|kanban|andon|takt|poka-yoke|5 Whys?|VSM|value stream|IIoT|MES|PLC|SCADA|PLI|SOP|changeovers?|bottlenecks?|downtime|scrap|rework)\b/gi;

function normalizeNumber(raw: string): string | null {
  const value = Number.parseFloat(raw.replace(/,/g, ''));
  return Number.isFinite(value) ? String(value) : null;
}

/**
 * Numbers in a post that a reader would treat as facts: percentages, money,
 * crore/lakh/million/billion amounts, multipliers, and any figure of 100 or
 * more that is not a year. Small counts ("3 steps") are ignored.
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
  return found;
}

/** Labels of checkable numbers in the post whose value never appears in the source. */
export function findUnsupportedNumbers(post: string, source: string): string[] {
  const sourceValues = new Set<string>();
  for (const match of (source || '').matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const value = normalizeNumber(match[0]);
    if (value !== null) sourceValues.add(value);
  }
  const unsupported = extractCheckableNumbers(post)
    .filter(({ value }) => !sourceValues.has(value))
    .map(({ label }) => label);
  return [...new Set(unsupported)];
}

@Injectable()
export class DraftQualityService {
  /**
   * Evaluates a LinkedIn draft on 4 actionable dimensions (0–100 total)
   * without spending LLM tokens.
   */
  score(
    content: string,
    options: QualityScoreOptions = {},
  ): QualityScoreBreakdown {
    const text = (content || '').trim();
    const warnings: string[] = [];

    // 1. Hook strength in the first 210 chars (before "...see more") [0-30]
    const fold = text.slice(0, 210);
    const firstLine = text.split('\n')[0] || '';
    let hookScore = 16;
    if (
      /\d|%|₹|\$|crore|lakh|vs\.|why|stop|most|\b(OEE|DPMO|PPM|SMED|TPM|MES|IIoT|PLI|Cpk|MTBF|MTTR|SPC|DMAIC|Gemba)\b/i.test(
        fold,
      )
    ) {
      hookScore += 8;
    }
    if (fold.includes('\n')) {
      hookScore += 4;
    }
    if (GENERIC_OPENERS.test(fold)) {
      hookScore -= 10;
      warnings.push('Hook opens with generic filler before the 210-char fold.');
    }
    if (fold.length < 40) {
      hookScore -= 6;
      warnings.push('Opening hook is too short to build tension.');
    }
    if (firstLine.trim().endsWith('?')) {
      hookScore -= 3;
      warnings.push(
        'Open with a fact or a point of view rather than a question.',
      );
    }
    if (firstLine.length > 220) {
      hookScore -= 3;
      warnings.push(
        'First line runs past the "...see more" fold; make it shorter.',
      );
    }
    hookScore = Math.max(0, Math.min(30, hookScore));

    // 2. Mobile readability & length [0-25]
    let readabilityScore = 10;
    const len = text.length;
    if (len >= 900 && len <= 1950) {
      readabilityScore += 8;
    } else if (len >= 600 && len <= 2400) {
      readabilityScore += 4;
      if (len > 1950)
        warnings.push(
          'Post exceeds 1,950 chars; consider tightening for mobile.',
        );
    } else {
      warnings.push(
        len < 600
          ? 'Post is under 600 chars and may lack operational depth.'
          : 'Post is too long (>2,400 chars) for high mobile completion.',
      );
    }

    const paragraphs = text.split(/\n\s*\n/).filter(Boolean);
    // LinkedIn keeps single line breaks, so a list with one item per line
    // reads easily. Only a long unbroken line is a wall of text.
    const longestLine = text
      .split('\n')
      .reduce((max, line) => Math.max(max, line.trim().length), 0);
    if (paragraphs.length >= 4 && longestLine <= 360) {
      readabilityScore += 7;
    } else if (paragraphs.length >= 3) {
      readabilityScore += 3;
      if (longestLine > 360) {
        warnings.push(
          'Contains a dense paragraph (>360 chars); break into 1-2 line blocks.',
        );
      }
    } else {
      warnings.push('Needs clearer whitespace breaks between paragraphs.');
    }
    if (MARKDOWN_SYNTAX.test(text)) {
      readabilityScore -= 3;
      warnings.push(
        'Remove markdown (**bold**, # headings); LinkedIn shows the raw symbols.',
      );
    }
    readabilityScore = Math.max(0, Math.min(25, readabilityScore));

    // 3. Specificity & Anti-Slop [0-25]
    let specificityScore = 19;
    const lower = text.toLowerCase();
    // Figures and named methods both make a post concrete. Asking only for
    // numbers would push writers to invent them.
    const withoutHashtags = text.replace(/#[\p{L}\d_]+/gu, '');
    const namedTerms = new Set(
      (withoutHashtags.match(CONCRETE_TERMS) || []).map((t) => t.toLowerCase()),
    );
    const concreteHits =
      extractCheckableNumbers(withoutHashtags).length + namedTerms.size;
    if (concreteHits >= 2) specificityScore += 6;
    else if (concreteHits === 1) specificityScore += 3;
    else
      warnings.push(
        'Add one concrete detail: a figure from the source, a named method (OEE, SMED, Cpk) or a specific shop-floor example.',
      );

    const foundBans = BANNED_PHRASES.filter((phrase) => lower.includes(phrase));
    if (foundBans.length > 0) {
      specificityScore -= foundBans.length * 6;
      warnings.push(`Remove AI cliché(s): ${foundBans.join(', ')}`);
    }

    if (TEMPLATE_LEAK_PATTERN.test(text)) {
      specificityScore -= 8;
      warnings.push(
        'Remove copied prompt instruction labels; write direct sentences.',
      );
    }

    if (options.sourceText?.trim()) {
      const unsupported = findUnsupportedNumbers(text, options.sourceText);
      if (unsupported.length > 0) {
        specificityScore -= Math.min(12, unsupported.length * 4);
        warnings.push(
          `Check these numbers against the source; they don't appear in it: ${unsupported.join(', ')}.`,
        );
      }
    }
    specificityScore = Math.max(0, Math.min(25, specificityScore));

    // 4. CTA & Hashtags [0-20]
    let ctaAndFormatScore = 8;
    const hashtags = text.match(/#[A-Za-z0-9_]+/g) || [];
    if (hashtags.length >= 3 && hashtags.length <= 6) {
      ctaAndFormatScore += 6;
    } else {
      warnings.push(
        hashtags.length < 3
          ? 'Include 3-5 focused industry hashtags.'
          : 'Too many hashtags (>6); keep to 3-5 for LinkedIn reach.',
      );
    }

    // The closing question or takeaway should sit near the end of the post.
    if (text.slice(-450).includes('?') || lower.includes('takeaway')) {
      ctaAndFormatScore += 6;
    } else {
      warnings.push(
        'End with a specific question for plant leaders or a one-line takeaway.',
      );
    }

    if (FOLLOW_REQUEST.test(text)) {
      ctaAndFormatScore -= 4;
      warnings.push(
        'Remove the follow/like request; the IGNOVA page already shows a Follow button.',
      );
    }

    if (TAKEAWAY_QUESTION_PATTERN.test(text)) {
      ctaAndFormatScore -= 4;
      warnings.push(
        'Keep "Takeaway:" as a statement and put the closing question on its own line.',
      );
    }
    ctaAndFormatScore = Math.max(0, Math.min(20, ctaAndFormatScore));

    const totalScore =
      hookScore + readabilityScore + specificityScore + ctaAndFormatScore;

    return {
      hookScore,
      readabilityScore,
      specificityScore,
      ctaAndFormatScore,
      totalScore,
      warnings,
    };
  }

  /** Warnings that the automatic polish pass should fix. */
  needsPolish(breakdown: QualityScoreBreakdown): boolean {
    return (
      breakdown.totalScore < 70 ||
      breakdown.warnings.some(
        (w) =>
          w.startsWith('Check these numbers') ||
          w.startsWith('Remove AI cliché') ||
          w.startsWith('Remove copied prompt') ||
          w.startsWith('Keep "Takeaway:"') ||
          w.startsWith('Remove the follow') ||
          w.startsWith('Remove markdown'),
      )
    );
  }
}
