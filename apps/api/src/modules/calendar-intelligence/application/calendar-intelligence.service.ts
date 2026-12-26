import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import {
  DAY_MS,
  atIstTime,
  istDateKey,
  startOfIstDay,
} from '../../../common/utils/ist-time';

const HOUR_MS = 60 * 60 * 1000;
const SEARCH_DAYS = 60;

interface PostingRules {
  maxPerDay: number;
  minHours: number;
  /** Hours of the Indian day. */
  startHour: number;
  endHour: number;
}

/** Suggests when to publish, in Indian time whatever zone the server runs in. */
@Injectable()
export class CalendarIntelligenceService {
  private readonly logger = new Logger(CalendarIntelligenceService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getRecommendedSlot(
    draftId: string,
    now: Date = new Date(),
  ): Promise<{ slot: Date; rationale: string }> {
    this.logger.log(`Calculating recommended slot for draft: ${draftId}`);

    const rules = await this.loadRules();
    const { maxPerDay, minHours, startHour, endHour } = rules;
    const minSpacingMs = minHours * HOUR_MS;
    const today = startOfIstDay(now);
    const taken = await this.prisma.scheduledPost.findMany({
      where: {
        // From this morning, so a post that is already out counts towards today.
        scheduledFor: {
          gte: new Date(today.getTime() - minSpacingMs),
          lt: new Date(today.getTime() + SEARCH_DAYS * DAY_MS + minSpacingMs),
        },
        status: { in: ['QUEUED', 'PUBLISHING', 'PUBLISHED'] },
      },
      select: { scheduledFor: true },
    });

    const hours = this.preferredHours(rules);
    for (let offset = 0; offset < SEARCH_DAYS; offset++) {
      const day = new Date(today.getTime() + offset * DAY_MS);
      const onThisDay = taken.filter(
        ({ scheduledFor }) => istDateKey(scheduledFor) === istDateKey(day),
      );
      if (onThisDay.length >= maxPerDay) continue;

      const slot = hours
        .map((hour) => atIstTime(day, { hour }))
        .find(
          (candidate) =>
            candidate > now &&
            taken.every(
              ({ scheduledFor }) =>
                Math.abs(scheduledFor.getTime() - candidate.getTime()) >=
                minSpacingMs,
            ),
        );
      if (slot) {
        const posts = maxPerDay === 1 ? '1 post' : `${maxPerDay} posts`;
        return {
          slot,
          rationale: `First free time under your posting rules: at most ${posts} a day, ${minHours} hours apart, between ${startHour}:00 and ${endHour}:00 IST.`,
        };
      }
    }

    throw new ConflictException(
      `There is no free posting time in the next ${SEARCH_DAYS} days. Pick a time yourself.`,
    );
  }

  private async loadRules(): Promise<PostingRules> {
    const rules: PostingRules = {
      maxPerDay: 1,
      minHours: 4,
      startHour: 8,
      endHour: 20,
    };
    const rows = await this.prisma.calendarRule.findMany({
      where: { isActive: true },
    });
    for (const { ruleType, config } of rows) {
      const values = config as Record<string, number | undefined>;
      if (ruleType === 'MAX_PER_DAY' && values.max) {
        rules.maxPerDay = values.max;
      }
      if (ruleType === 'SPACING' && values.minHours) {
        rules.minHours = values.minHours;
      }
      if (ruleType === 'ALLOWED_TIMES' && values.startHour !== undefined) {
        rules.startHour = values.startHour;
        rules.endHour = values.endHour ?? rules.endHour;
      }
    }
    return rules;
  }

  /** Splits the posting window into up to three parts and takes the middle of each. */
  private preferredHours({ maxPerDay, startHour, endHour }: PostingRules) {
    const parts = Math.min(maxPerDay, 3);
    const length = (endHour - startHour) / parts;
    return Array.from({ length: parts }, (_, i) =>
      Math.round(startHour + length * i + length / 2),
    );
  }
}
