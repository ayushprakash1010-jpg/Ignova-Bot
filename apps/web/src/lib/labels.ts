import { IGNOVA_TOPICS, IgnovaTopicKey } from "@ignova/shared-types";

/** "SIX_SIGMA" as people write it. Other text comes back unchanged. */
export function topicLabel(key: string): string {
  return IGNOVA_TOPICS[key as IgnovaTopicKey]?.label ?? key;
}

/** Trends about a topic are named by its key, the others in lower case. */
export function trendName(name: string): string {
  const label = topicLabel(name);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** How long a topic has waited for a post. Null: nothing in the last 60 days. */
export function lastPostLabel(days: number | null): string {
  if (days === null) return "No post in 60 days";
  if (days === 0) return "Last post today";
  if (days === 1) return "Last post yesterday";
  return `Last post ${days} days ago`;
}

const ARTICLE_STATUS_LABELS: Record<string, string> = {
  DISCOVERED: "Not analyzed yet",
  DEDUPLICATED: "Not analyzed yet",
  ANALYZED: "Analyzed",
  CLUSTERED: "In a story",
  CONTENT_GENERATED: "Draft written",
  SKIPPED: "Skipped",
  SEMANTIC_DUPLICATE: "Same news as another",
};

export function articleStatusLabel(status: string): string {
  return ARTICLE_STATUS_LABELS[status] ?? status;
}
