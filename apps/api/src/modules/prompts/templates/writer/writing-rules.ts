/**
 * Writing rules shared by the writer prompts and the format check, so the
 * model is told exactly what the check looks for.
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

/** Openers every manufacturing post uses, e.g. "Plant leaders often assume...". */
export const WORN_OPENERS =
  /^(most |many |some )?(indian )?(plant (leaders|heads|managers)|manufacturers|companies|factories|leaders)\b/i;

/**
 * A request to follow/repost, e.g. "Follow @IGNOVA CONSULTING for ...".
 * Discussion prompts ("Share your experience below") and shop-floor advice
 * ("Follow the defect upstream") are fine.
 */
export const FOLLOW_REQUEST =
  /^\s*(👉\s*)?(follow (@|ignova\b|us\b|our\b|me\b|for\b)|hit follow\b|like (and|&) share\b|repost\b)/im;

/** Markdown LinkedIn shows as raw symbols: **bold**, __bold__, "# Heading". */
export const MARKDOWN_SYNTAX = /\*\*[^*\n]+\*\*|__[^_\n]+__|^#{1,6}\s/m;

/** Prompt instructions accidentally copied verbatim into the post body. */
export const TEMPLATE_LEAK_PATTERN =
  /\b(what happened or what is at stake|what it takes on the shop floor to deliver it|what it means for indian manufacturers, suppliers or plant leaders|scale & capex \/ deployment|shop-floor execution mandate|india ecosystem impact)\s*:/i;

/** Label lines that make every post read like the same template. */
export const LABEL_LINES =
  /^\s*(the move|why it matters|the lesson|(key |the )?takeaways?|bottom line)\s*:/im;
