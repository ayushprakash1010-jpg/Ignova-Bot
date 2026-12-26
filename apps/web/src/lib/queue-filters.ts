import { IGNOVA_TOPICS, IgnovaTopicKey } from "@ignova/shared-types";

export const QUEUE_STATUSES = {
  DRAFT: "Pending Review",
  APPROVED: "Approved",
  SCHEDULED: "Scheduled",
  PUBLISHED: "Published",
  REJECTED: "Rejected",
} as const;
export type QueueStatus = keyof typeof QUEUE_STATUSES;

export interface QueueFilters {
  status: QueueStatus;
  topic: IgnovaTopicKey | null;
}

/** The filters live in the address, so Back and reload keep them. */
export function readQueueFilters(
  params: Pick<URLSearchParams, "get">,
): QueueFilters {
  const status = params.get("status") ?? "";
  const topic = params.get("topic") ?? "";
  return {
    status: Object.hasOwn(QUEUE_STATUSES, status)
      ? (status as QueueStatus)
      : "DRAFT",
    topic: Object.hasOwn(IGNOVA_TOPICS, topic)
      ? (topic as IgnovaTopicKey)
      : null,
  };
}

/** The part of the address after the path. Empty for the usual view. */
export function queueQuery({ status, topic }: QueueFilters): string {
  const params = new URLSearchParams();
  if (status !== "DRAFT") params.set("status", status);
  if (topic) params.set("topic", topic);
  return params.size > 0 ? `?${params}` : "";
}
