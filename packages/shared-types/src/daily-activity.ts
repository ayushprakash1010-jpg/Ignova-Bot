import type { IgnovaTopicKey } from "./brand.config";
import type { RejectReason } from "./draft-review";

export interface ActivityPost {
  topic: IgnovaTopicKey | null;
  title: string;
  /** When it went out, or when it is due. */
  at: string;
  /** False: it was sent, but LinkedIn's post id never came back. */
  isConfirmed: boolean;
}

/** What happened to posts and drafts lately, and what is coming. */
export interface DailyActivity {
  /** Posts sent in the last 24 hours, newest first. */
  published: ActivityPost[];
  /** Posts in the queue, the next one first. */
  queued: ActivityPost[];
  /** Posts that failed and wait for someone to decide, however old. */
  failedPosts: number;
  /** Drafts written in the last 24 hours. Every topic is listed. */
  newDrafts: Array<{ topic: IgnovaTopicKey; count: number }>;
  /** Drafts waiting for an editor, however old. */
  waitingDrafts: number;
  /** Topics with nothing published in the last week and nothing queued for the next. */
  topicsWithoutPost: IgnovaTopicKey[];
  /** Why editors rejected drafts in the last 7 days, the most common reason first. */
  rejectReasons: Array<{ reason: RejectReason; count: number }>;
  /** Sources behind those that were off topic or old news, the worst first. */
  weakSources: Array<{ name: string; count: number }>;
}
