import { IGNOVA_BRAND } from '@ignova/shared-types';
import {
  buildCoverUrl,
  toPublicImageUrl,
} from '../../../common/utils/cover-url';
import { findUnsupportedNumbers } from './post-checks';

/** Longer than this, the writer ignored the brief and the title reads better. */
const MAX_HEADLINE_LENGTH = 90;

/** What a cover needs to know about a draft. Prisma drafts fit as they are. */
export interface CoverDraft {
  topicKey?: string | null;
  coverHeadline?: string | null;
  customImageUrl?: string | null;
  article?: { title: string } | null;
  topic?: { name: string } | null;
  cluster?: { theme: string | null } | null;
  trend?: { name: string } | null;
}

/**
 * The writer's cover headline, or undefined when it can't be used. A number
 * that isn't in the source never reaches the image.
 */
export function cleanCoverHeadline(
  headline: string | undefined,
  sourceText: string,
): string | undefined {
  const text = (headline ?? '')
    .replace(/["“”*#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!]+$/, '');
  if (!text || text.length > MAX_HEADLINE_LENGTH) return undefined;
  return findUnsupportedNumbers(text, sourceText).length > 0 ? undefined : text;
}

/** The words on the cover: the writer's headline, else the title of the source. */
export function coverTitle(draft: CoverDraft): string {
  return (
    draft.coverHeadline ||
    draft.article?.title ||
    draft.topic?.name ||
    draft.cluster?.theme ||
    draft.trend?.name ||
    IGNOVA_BRAND.subTagline
  );
}

/** The IGNOVA cover for a draft. */
export function draftCoverUrl(draft: CoverDraft, baseUrl: string): string {
  return buildCoverUrl(baseUrl, {
    title: coverTitle(draft),
    topic: draft.topicKey,
  });
}

/**
 * The image that is posted with a draft: the one chosen in the studio, else the
 * IGNOVA cover. The news site's own photo is never used, because it belongs to
 * the publisher or its photo agency.
 */
export function postImageUrl(draft: CoverDraft, baseUrl: string): string {
  return (
    toPublicImageUrl(draft.customImageUrl, baseUrl) ??
    draftCoverUrl(draft, baseUrl)
  );
}
