import type { IgnovaTopicKey } from "./brand.config";

/** Why an editor turns a draft down, in the order they are offered. */
export const REJECT_REASONS = {
  OFF_TOPIC: "Off topic for IGNOVA",
  OLD_NEWS: "Old or repeated news",
  WEAK_OPENING: "Weak opening",
  GENERIC: "Sounds generic",
  DOUBTFUL_FACTS: "Doubtful facts",
  WRONG_TONE: "Wrong tone",
  OTHER: "Something else",
} as const;

export type RejectReason = keyof typeof REJECT_REASONS;

export const REJECT_REASON_KEYS = Object.keys(REJECT_REASONS) as RejectReason[];

export const MAX_REJECT_NOTE = 500;

/** Where a topic stands on LinkedIn. */
export interface TodayTopic {
  topic: IgnovaTopicKey;
  /** Null: nothing published in the last 60 days. */
  daysSincePublished: number | null;
  nextQueuedAt: string | null;
}

export interface TodayDraft {
  id: string;
  topic: IgnovaTopicKey;
  title: string;
  /** Where the facts come from. Empty for playbooks and custom posts. */
  sources: Array<{ name: string; url: string }>;
  sourceType: string;
  createdAt: string;
  /** When the news came out, if the draft is about one article. */
  newsDate: string | null;
  /** Exactly the text and the image that are posted. */
  text: string;
  imageUrl: string;
  hasCarousel: boolean;
  /** Read it with `readPostQuality`. */
  scoreBreakdown: unknown;
}

/** GET /content/today */
export interface TodayAnswer {
  /** The six topics, the one that has waited longest for a post first. */
  topics: TodayTopic[];
  /** The best draft of each topic in that order, then each second best, ... */
  drafts: TodayDraft[];
}
