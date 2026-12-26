import { Logger } from '@nestjs/common';
import { CalendarIntelligenceService } from './calendar-intelligence.service';

/** Indian clock time on a date, as an instant. */
const ist = (text: string) => new Date(`${text}:00+05:30`);

function setup({
  rules = [],
  taken = [],
}: {
  rules?: Array<{ ruleType: string; config: unknown }>;
  taken?: Date[];
} = {}) {
  const prisma = {
    calendarRule: { findMany: jest.fn().mockResolvedValue(rules) },
    scheduledPost: {
      findMany: jest.fn(({ where: { scheduledFor } }) =>
        Promise.resolve(
          taken
            .filter((d) => d >= scheduledFor.gte && d < scheduledFor.lt)
            .map((date) => ({ scheduledFor: date })),
        ),
      ),
    },
  };
  const service = new CalendarIntelligenceService(prisma as any);
  return {
    prisma,
    suggest: async (now: Date) =>
      (await service.getRecommendedSlot('draft-1', now)).slot,
    service,
  };
}

const twoADay = { ruleType: 'MAX_PER_DAY', config: { max: 2 } };

describe('CalendarIntelligenceService.getRecommendedSlot', () => {
  const originalZone = process.env.TZ;
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });
  afterEach(() => {
    if (originalZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalZone;
    jest.restoreAllMocks();
  });

  // Render runs in UTC. The same code used to suggest 19:30 IST there.
  it.each(['UTC', 'Asia/Kolkata', 'America/Los_Angeles'])(
    'suggests Indian office hours on a server in %s',
    async (zone) => {
      process.env.TZ = zone;

      await expect(setup().suggest(ist('2026-12-28T07:00'))).resolves.toEqual(
        ist('2026-12-28T14:00'),
      );
      const { suggest } = setup({ rules: [twoADay] });
      await expect(suggest(ist('2026-12-28T07:00'))).resolves.toEqual(
        ist('2026-12-28T11:00'),
      );
      await expect(suggest(ist('2026-12-28T12:00'))).resolves.toEqual(
        ist('2026-12-28T17:00'),
      );
    },
  );

  it('uses the Indian day late in the evening, when UTC is a day behind', async () => {
    // 01:30 on the 29th in India is still the 28th in UTC.
    const { suggest } = setup({ taken: [ist('2026-12-29T09:00')] });

    await expect(suggest(ist('2026-12-29T01:30'))).resolves.toEqual(
      ist('2026-12-30T14:00'),
    );
  });

  it('counts a post that already went out this morning', async () => {
    const { suggest } = setup({ taken: [ist('2026-12-28T09:30')] });

    await expect(suggest(ist('2026-12-28T10:00'))).resolves.toEqual(
      ist('2026-12-29T14:00'),
    );
  });

  it('keeps the spacing between posts', async () => {
    const { suggest } = setup({
      rules: [twoADay],
      taken: [ist('2026-12-28T09:00')],
    });

    // 11:00 is only 2 hours later, so the afternoon time is next.
    await expect(suggest(ist('2026-12-28T08:00'))).resolves.toEqual(
      ist('2026-12-28T17:00'),
    );
  });

  it('counts posts that are being sent as well as queued and published ones', async () => {
    const { suggest, prisma } = setup();
    await suggest(ist('2026-12-28T07:00'));

    const { where } = prisma.scheduledPost.findMany.mock.calls[0][0] as any;
    expect(where.status.in).toEqual(['QUEUED', 'PUBLISHING', 'PUBLISHED']);
  });

  it('explains the time with the rules it used', async () => {
    const { service } = setup({
      rules: [
        twoADay,
        { ruleType: 'SPACING', config: { minHours: 6 } },
        { ruleType: 'ALLOWED_TIMES', config: { startHour: 9, endHour: 18 } },
      ],
    });

    const { rationale } = await service.getRecommendedSlot(
      'draft-1',
      ist('2026-12-28T07:00'),
    );

    expect(rationale).toBe(
      'First free time under your posting rules: at most 2 posts a day, 6 hours apart, between 9:00 and 18:00 IST.',
    );
  });

  it('says so when every day is taken', async () => {
    const taken = Array.from(
      { length: 61 },
      (_, i) => new Date(ist('2026-12-28T14:00').getTime() + i * 86_400_000),
    );

    await expect(
      setup({ taken }).suggest(ist('2026-12-28T07:00')),
    ).rejects.toThrow('no free posting time');
  });
});
