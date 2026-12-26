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
