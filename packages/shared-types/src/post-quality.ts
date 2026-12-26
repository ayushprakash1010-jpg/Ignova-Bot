/** Characters in a LinkedIn post. LinkedIn refuses anything over `limit`. */
export const POST_LENGTH = { min: 800, max: 1600, limit: 3000 } as const;

/** A problem found in a post by fixed rules, without AI. */
export interface PostIssue {
  /** "fix": put it right before publishing. "suggest": worth a look. */
  level: "fix" | "suggest";
  message: string;
}

/** What the AI reviewer scores, each from 1 (poor) to 5 (excellent). */
export const REVIEW_CRITERIA = {
  usefulness: "Useful",
  specificity: "Specific",
  viewpoint: "Point of view",
  fit: "Fits IGNOVA",
  voice: "Sounds human",
} as const;

export type ReviewCriterion = keyof typeof REVIEW_CRITERIA;

export interface PostReview extends Record<ReviewCriterion, number> {
  /** The one change that would improve the post most. */
  comment: string;
}

/** Stored with each version of a post. */
export interface PostQuality {
  issues: PostIssue[];
  /** Null until the AI reviewer has read this exact text. */
  review: PostReview | null;
}

/** The five scores as one number from 20 to 100. */
export function reviewScore(review: PostReview): number {
  const criteria = Object.keys(REVIEW_CRITERIA) as ReviewCriterion[];
  return criteria.reduce((sum, key) => sum + review[key], 0) * 4;
}

/**
 * Reads a stored score. Versions saved before the AI review hold an older
 * format check that gave nearly every post 98, so those count as not reviewed.
 */
export function readPostQuality(stored: unknown): PostQuality | null {
  const quality = stored as PostQuality | null | undefined;
  return Array.isArray(quality?.issues) ? quality : null;
}
