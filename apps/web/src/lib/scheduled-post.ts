export type PostStatus =
  "QUEUED" | "PUBLISHING" | "PUBLISHED" | "FAILED" | "CANCELED";

/** How often a page looks again while a post is being sent. */
export const PUBLISH_POLL_MS = 8000;

export interface PostOutcome {
  status: PostStatus;
  /**
   * True: LinkedIn's post id came back, or a person checked. False: the post
   * was sent, or may have been, but nothing confirmed it. Null: not sent.
   */
  publishConfirmed?: boolean | null;
}

/** Nobody knows yet whether the post is on LinkedIn, so it must not be sent again. */
export function isUnconfirmed({ status, publishConfirmed }: PostOutcome) {
  return (
    publishConfirmed === false &&
    (status === "PUBLISHED" || status === "FAILED")
  );
}
