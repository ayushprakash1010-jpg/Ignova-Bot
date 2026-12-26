import { Injectable, Logger } from '@nestjs/common';
import { ArticleTopic } from '@prisma/client';
import { RejectReason } from '@ignova/shared-types';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { sanitizeForPrompt } from '../../../common/utils/prompt-sanitizer';
import { DAY_MS } from '../../../common/utils/ist-time';
import { openingLine } from '../domain/post-checks';

const LOOKBACK_DAYS = 30;
const MAX_REJECTIONS = 20;
const MAX_LESSONS = 3;
const MAX_NOTES = 2;

/**
 * What the writer should do about each reason. The other reasons are about the
 * choice of the story, which the writer can't change.
 */
const ADVICE: Partial<Record<RejectReason, string>> = {
  WEAK_OPENING:
    'The opening was weak. Start with the most specific fact, place or decision.',
  GENERIC:
    'It sounded generic. Every paragraph needs a detail that only this source has.',
  DOUBTFUL_FACTS:
    'Its facts were doubted. State only what the source says, and leave out anything uncertain.',
  WRONG_TONE:
    'The tone was wrong. Write plainly and calmly, as one plant person to another.',
  OTHER: 'The editor turned it down.',
};
const REASONS = Object.keys(ADVICE);

/** Turns the reasons editors gave for rejected drafts into advice for the writer. */
@Injectable()
export class RejectLessonsService {
  private readonly logger = new Logger(RejectLessonsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Empty when no draft of this topic was rejected for its writing lately. */
  async forTopic(topicKey: ArticleTopic, now = new Date()): Promise<string> {
    try {
      const rejected = await this.prisma.contentDraft.findMany({
        where: {
          topicKey,
          status: 'REJECTED',
          rejectedAt: { gte: new Date(now.getTime() - LOOKBACK_DAYS * DAY_MS) },
          OR: [
            { rejectReason: { in: REASONS.filter((r) => r !== 'OTHER') } },
            { rejectReason: 'OTHER', rejectNote: { not: null } },
          ],
        },
        orderBy: { rejectedAt: 'desc' },
        take: MAX_REJECTIONS,
        select: {
          rejectReason: true,
          rejectNote: true,
          selectedVersionId: true,
          versions: { select: { id: true, content: true } },
        },
      });
      if (rejected.length === 0) return '';

      const lessons = REASONS.map((reason) => ({
        reason: reason as RejectReason,
        drafts: rejected.filter((draft) => draft.rejectReason === reason),
      }))
        .filter(({ drafts }) => drafts.length > 0)
        .sort((a, b) => b.drafts.length - a.drafts.length)
        .slice(0, MAX_LESSONS)
        .map(({ reason, drafts }) => {
          const latest = drafts[0].versions.find(
            ({ id }) => id === drafts[0].selectedVersionId,
          );
          const opening = latest && openingLine(latest.content);
          const notes = drafts
            .map((draft) => sanitizeForPrompt(draft.rejectNote ?? '', 300))
            .filter(Boolean)
            .slice(0, MAX_NOTES);
          return [
            `- ${ADVICE[reason]} (${drafts.length} ${drafts.length === 1 ? 'draft' : 'drafts'})`,
            reason === 'WEAK_OPENING' &&
              opening &&
              `  It opened with: "${sanitizeForPrompt(opening, 200)}"`,
            ...notes.map((note) => `  The editor wrote: "${note}"`),
          ]
            .filter(Boolean)
            .join('\n');
        });

      return `Why editors turned down recent drafts on this topic:\n${lessons.join('\n')}`;
    } catch (err: any) {
      this.logger.warn(`Reject reasons skipped: ${err.message}`);
      return '';
    }
  }
}
