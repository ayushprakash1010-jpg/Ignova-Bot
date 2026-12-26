import { IGNOVA_TOPIC_KEYS, IgnovaTopicKey } from '@ignova/shared-types';

/** Falls back to Manufacturing in India for unknown or missing topics. */
export function resolveTopicKey(value: unknown): IgnovaTopicKey {
  const key = String(value || '').toUpperCase();
  return (IGNOVA_TOPIC_KEYS as string[]).includes(key)
    ? (key as IgnovaTopicKey)
    : 'MANUFACTURING_IN_INDIA';
}

/** Most common valid topic in a group of articles (ties: first seen), if any. */
export function dominantTopic(
  topics: Array<string | null | undefined>,
): IgnovaTopicKey | undefined {
  const counts = new Map<IgnovaTopicKey, number>();
  for (const topic of topics) {
    if (topic && (IGNOVA_TOPIC_KEYS as string[]).includes(topic)) {
      const key = topic as IgnovaTopicKey;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  let best: IgnovaTopicKey | undefined;
  for (const [key, count] of counts) {
    if (best === undefined || count > (counts.get(best) ?? 0)) best = key;
  }
  return best;
}
