import { IgnovaTopicKey } from '@ignova/shared-types';
import { DAY_MS } from '../../../common/utils/ist-time';

/**
 * How old a story may be, by topic. Plant news dates within days, while a good
 * kaizen or quality case stays useful for weeks, and far fewer are published.
 */
export const STORY_WINDOW_DAYS: Record<IgnovaTopicKey, number> = {
  MANUFACTURING_IN_INDIA: 14,
  INDUSTRY_4_0: 21,
  IOT_IMPLEMENTATION: 30,
  BUILDING_LEADERS: 30,
  LEAN_MANUFACTURING: 60,
  SIX_SIGMA: 60,
};

const DEFAULT_WINDOW_DAYS = 21;

/** The longest window among a source's topics. */
export function storyWindowDays(topics: readonly string[] = []): number {
  const windows = topics
    .map((topic) => STORY_WINDOW_DAYS[topic as IgnovaTopicKey])
    .filter(Boolean);
  return windows.length > 0 ? Math.max(...windows) : DEFAULT_WINDOW_DAYS;
}

/**
 * A Google News search as an RSS feed.
 *
 * The date filter goes first: Google ignores whatever comes after the first 30
 * or so words, and without the filter it returns stories from past years.
 */
export function googleNewsSearchUrl(query: string, days: number): string {
  const search = encodeURIComponent(`when:${days}d ${query}`);
  return `https://news.google.com/rss/search?q=${search}&hl=en-IN&gl=IN&ceid=IN:en`;
}

/** The feed's publish date, or now if it is missing, invalid or in the future. */
export function parsePublishedAt(value?: string, now = new Date()): Date {
  const date = value ? new Date(value) : null;
  const valid =
    date &&
    !Number.isNaN(date.getTime()) &&
    date.getTime() <= now.getTime() + DAY_MS;
  return valid ? date : now;
}

/**
 * What the news hunter searches for. The Google News feeds in the source
 * catalogue search the same topics with other words, so the two find
 * different stories.
 */
export const HUNTER_SEARCHES: Record<IgnovaTopicKey, string> = {
  MANUFACTURING_IN_INDIA:
    '("new plant" OR "manufacturing plant" OR "manufacturing facility" OR "factory expansion" OR "PLI scheme") India (crore OR capacity)',
  INDUSTRY_4_0:
    '("Industry 4.0" OR "smart factory" OR "digital twin" OR "industrial robots" OR "factory automation") (plant OR manufacturer) India',
  IOT_IMPLEMENTATION:
    '("Industrial IoT" OR IIoT OR "predictive maintenance" OR "condition monitoring" OR OEE) (plant OR factory)',
  LEAN_MANUFACTURING:
    '(kaizen OR "TPM award" OR "lean manufacturing" OR "continuous improvement") (plant OR factory) manufacturing',
  SIX_SIGMA:
    '("zero defect" OR "quality circle" OR "rejection rate" OR PPM OR "quality award" OR Deming) India (plant OR supplier OR manufacturing)',
  BUILDING_LEADERS:
    '(apprenticeship OR upskilling OR "skill development" OR supervisors) (factory OR plant OR manufacturing) India',
};
