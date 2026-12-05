/**
 * Writing rules shared by the writer prompts and DraftQualityService, so the
 * model is told exactly what the quality gate checks for.
 */

/** Phrases that make a post read as generic AI copy. Lower-case, no overlaps. */
export const BANNED_PHRASES = [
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
  'delve',
  'tapestry',
  'navigate the landscape',
  'unlock the power',
  'revolutionize',
  'synergy',
  'cutting-edge',
] as const;

/** Openers that waste the ~210 characters shown before "...see more". */
export const GENERIC_OPENERS =
  /^(exciting news|happy to share|thrilled to|delighted to announce|in today|in the ever|in an era|did you know|let'?s talk about|let us talk about|imagine a|are you ready)/i;

/**
 * A request to follow/repost, e.g. "Follow @IGNOVA CONSULTING for ...".
 * Discussion prompts such as "Share your experience below" are fine.
 */
export const FOLLOW_REQUEST =
  /^\s*(👉\s*)?(follow\b|hit follow\b|like (and|&) share\b|repost\b)/im;

/** Markdown LinkedIn shows as raw symbols: **bold**, __bold__, "# Heading". */
export const MARKDOWN_SYNTAX = /\*\*[^*\n]+\*\*|__[^_\n]+__|^#{1,6}\s/m;
