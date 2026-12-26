import { PostQuality, reviewScore } from '@ignova/shared-types';
import { DAY_MS } from '../../../common/utils/ist-time';
import { countFixes } from './post-checks';

/** News older than this goes behind fresher drafts of the same topic. */
const FRESH_NEWS_DAYS = 7;

/** Higher is better: fewest serious problems, then the best AI score. */
export function qualityRank(quality: PostQuality): number {
  return (
    (quality.review ? reviewScore(quality.review) : 0) -
    countFixes(quality.issues) * 1000
  );
}

export interface RankedDraft {
  quality: PostQuality | null;
  createdAt: Date;
  /** When the news came out. Null for playbooks and custom posts. */
  newsDate: Date | null;
}

/** Sorts the drafts of one topic: reviewed and fresh ones first, best first. */
export function compareDrafts(now: Date) {
  const tier = ({ quality, newsDate }: RankedDraft) => {
    if (!quality?.review) return 2;
    const age = newsDate ? now.getTime() - newsDate.getTime() : 0;
    return age > FRESH_NEWS_DAYS * DAY_MS ? 1 : 0;
  };
  return (a: RankedDraft, b: RankedDraft) =>
    tier(a) - tier(b) ||
    (b.quality ? qualityRank(b.quality) : 0) -
      (a.quality ? qualityRank(a.quality) : 0) ||
    b.createdAt.getTime() - a.createdAt.getTime();
}
