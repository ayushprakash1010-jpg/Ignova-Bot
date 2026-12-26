import {
  atIstTime,
  formatIst,
  istDateKey,
  istHour,
  istWeekday,
  lastDueAt,
  startOfIstDay,
} from './ist-time';

// Every instant is written in UTC, as Render sees it. IST is UTC+05:30.
describe('IST time helpers', () => {
  it('starts the Indian day at 18:30 UTC the evening before', () => {
    expect(startOfIstDay(new Date('2026-12-25T10:00:00Z')).toISOString()).toBe(
      '2026-12-24T18:30:00.000Z',
    );
    // 19:00 UTC is already the next day in India.
    expect(startOfIstDay(new Date('2026-12-25T19:00:00Z')).toISOString()).toBe(
      '2026-12-25T18:30:00.000Z',
    );
  });

  it('reads the hour, weekday and date on an Indian clock', () => {
    const lateFriday = new Date('2026-12-25T19:00:00Z'); // Sat 00:30 IST
    expect(istHour(lateFriday)).toBe(0);
    expect(istWeekday(lateFriday)).toBe(6);
    expect(istDateKey(lateFriday)).toBe('2026-12-26');
  });

  it('places a clock time on the right Indian day', () => {
    expect(
      atIstTime(new Date('2026-12-25T19:00:00Z'), {
        hour: 9,
        minute: 30,
      }).toISOString(),
    ).toBe('2026-12-26T04:00:00.000Z');
  });

  it('finds when a daily schedule was last due', () => {
    const daily = { hour: 5, minute: 30 };
    // 05:29 IST: today's run is still to come, so yesterday's is the last one.
    expect(
      lastDueAt(daily, new Date('2026-12-24T23:59:00Z')).toISOString(),
    ).toBe('2026-12-24T00:00:00.000Z');
    expect(
      lastDueAt(daily, new Date('2026-12-25T00:00:00Z')).toISOString(),
    ).toBe('2026-12-25T00:00:00.000Z');
  });

  it('finds when a weekly schedule was last due', () => {
    const sundays = { hour: 5, minute: 30, weekday: 0 };
    // Friday 25 December 2026 -> Sunday 20 December.
    expect(
      lastDueAt(sundays, new Date('2026-12-25T10:00:00Z')).toISOString(),
    ).toBe('2026-12-20T00:00:00.000Z');
  });

  it('formats times for people in IST', () => {
    expect(formatIst(new Date('2026-12-25T03:15:00Z'))).toMatch(
      /^25 Dec, 8:45\sam IST$/i,
    );
  });
});
