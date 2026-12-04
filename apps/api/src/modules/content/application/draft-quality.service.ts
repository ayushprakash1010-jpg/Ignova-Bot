import { Injectable } from '@nestjs/common';
import { QualityScoreBreakdown } from '@ignova/shared-types';

const BANNED_PHRASES = [
  'broader trend',
  'broader shift',
  'broader pattern',
  'broader narrative',
  'broader landscape',
  'underscores the growing',
  'underscores how',
  "in today's fast-paced world",
  'in an era of',
  'game-changer',
  'game changer',
  'paradigm shift',
  'testament to',
  'delve into',
  'tapestry',
  'navigate the landscape',
];

@Injectable()
export class DraftQualityService {
  /**
   * Evaluates a LinkedIn draft on 4 actionable dimensions (0–100 total)
   * without spending LLM tokens.
   */
  score(content: string): QualityScoreBreakdown {
    const text = (content || '').trim();
    const warnings: string[] = [];

    // 1. Hook strength in the first 210 chars (before "...see more") [0-30]
    const fold = text.slice(0, 210);
    let hookScore = 16;
    if (/\d|%|\₹|\$|crore|lakh|oee|dpmo|vs\.|why|stop|most/i.test(fold)) {
      hookScore += 8;
    }
    if (fold.includes('\n')) {
      hookScore += 4;
    }
    if (
      /^(exciting news|happy to share|in today|delighted to announce)/i.test(
        fold,
      )
    ) {
      hookScore -= 10;
      warnings.push('Hook opens with generic filler before the 210-char fold.');
    }
    if (fold.length < 40) {
      hookScore -= 6;
      warnings.push('Opening hook is too short to build tension.');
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
    const maxParaLen = paragraphs.reduce(
      (max, p) => Math.max(max, p.length),
      0,
    );
    if (paragraphs.length >= 4 && maxParaLen <= 360) {
      readabilityScore += 7;
    } else if (paragraphs.length >= 3) {
      readabilityScore += 3;
      if (maxParaLen > 360) {
        warnings.push(
          'Contains a dense paragraph (>360 chars); break into 1-2 line blocks.',
        );
      }
    } else {
      warnings.push('Needs clearer whitespace breaks between paragraphs.');
    }
    readabilityScore = Math.max(0, Math.min(25, readabilityScore));

    // 3. Specificity & Anti-Slop [0-25]
    let specificityScore = 15;
    const lower = text.toLowerCase();
    const numericHits = (
      text.match(
        /\b\d+(?:\.\d+)?%|\₹[\d,.]+|\$\d+|OEE|DMAIC|SMED|TPM|Cp|Cpk|DPMO|MTBF\b/gi,
      ) || []
    ).length;
    if (numericHits >= 2) specificityScore += 6;
    else if (numericHits === 1) specificityScore += 3;
    else
      warnings.push(
        'Add at least 1-2 concrete operational metrics or benchmarks.',
      );

    if (text.includes('@')) specificityScore += 4;

    const foundBans = BANNED_PHRASES.filter((phrase) => lower.includes(phrase));
    if (foundBans.length > 0) {
      specificityScore -= foundBans.length * 6;
      warnings.push(`Remove AI cliché(s): ${foundBans.join(', ')}`);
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

    if (
      text.includes('?') ||
      lower.includes('ignova') ||
      lower.includes('takeaway')
    ) {
      ctaAndFormatScore += 6;
    } else {
      warnings.push('Add a closing discussion question or Ignova CTA.');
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
}
