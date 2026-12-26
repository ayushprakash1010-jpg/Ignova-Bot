import { DAY_MS } from '../../../common/utils/ist-time';
import { hostnameOf } from './publisher';

/**
 * Feed items that aren't worth reading: dropped before anything is downloaded
 * or sent to the AI.
 */

/** Market-report shops and paid press-release sites. */
const BLOCKED_DOMAINS = [
  'einnews.com',
  'einpresswire.com',
  'imarcgroup.com',
  'marketsandmarkets.com',
  'newsbreak.com',
  'openpr.com',
  'yespress.io',
];

/** "Smart Factory Market Size to Reach USD 200 Billion", wherever it is posted. */
const MARKET_REPORT_TITLE =
  /\bmarket\s+(size|report|research|outlook|forecast|analysis|to\s+(reach|hit|surpass|grow))\b|\bCAGR\b/i;

const NON_ARTICLE_URL =
  /\/(videoshow|photogallery|web-stories|podcasts?|live-blog)\//i;

export interface Story {
  title: string;
  url: string;
  /** The publisher's site, when the feed names it. Google News does. */
  publisherUrl?: string;
  publishedAt?: Date | null;
}

export function isBlockedPublisher(url?: string | null): boolean {
  const host = hostnameOf(url);
  return BLOCKED_DOMAINS.some(
    (domain) => host === domain || host?.endsWith(`.${domain}`),
  );
}

export function isTooOld(
  publishedAt: Date | null | undefined,
  maxAgeDays: number,
  now = new Date(),
): boolean {
  if (!publishedAt || Number.isNaN(publishedAt.getTime())) return false;
  return now.getTime() - publishedAt.getTime() > maxAgeDays * DAY_MS;
}

export function isWorthReading(
  story: Story,
  maxAgeDays: number,
  now = new Date(),
): boolean {
  return !(
    NON_ARTICLE_URL.test(story.url) ||
    MARKET_REPORT_TITLE.test(story.title) ||
    isBlockedPublisher(story.publisherUrl) ||
    isBlockedPublisher(story.url) ||
    isTooOld(story.publishedAt, maxAgeDays, now)
  );
}
