/**
 * Calendar maths in Indian Standard Time.
 *
 * The API runs in UTC on Render, while editors, posting windows and daily caps
 * all mean Indian time. India has no daylight saving, so a fixed offset is exact.
 */
export const IST_TIME_ZONE = 'Asia/Kolkata';

const MINUTE_MS = 60 * 1000;
const IST_OFFSET_MS = 330 * MINUTE_MS;
export const DAY_MS = 24 * 60 * MINUTE_MS;

export interface IstTimeOfDay {
  hour: number;
  minute?: number;
}

export interface IstSchedule extends IstTimeOfDay {
  /** 0 = Sunday. Left out for a daily schedule. */
  weekday?: number;
}

/** Shifts an instant so that its UTC fields read as Indian clock fields. */
function toIstFields(date: Date): Date {
  return new Date(date.getTime() + IST_OFFSET_MS);
}

export function istHour(date: Date): number {
  return toIstFields(date).getUTCHours();
}

/** 0 = Sunday. */
export function istWeekday(date: Date): number {
  return toIstFields(date).getUTCDay();
}

/** Midnight in India at the start of the day that contains `date`. */
export function startOfIstDay(date: Date = new Date()): Date {
  const fields = toIstFields(date);
  fields.setUTCHours(0, 0, 0, 0);
  return new Date(fields.getTime() - IST_OFFSET_MS);
}

/** The instant of an Indian clock time on the Indian day that contains `date`. */
export function atIstTime(
  date: Date,
  { hour, minute = 0 }: IstTimeOfDay,
): Date {
  return new Date(
    startOfIstDay(date).getTime() + (hour * 60 + minute) * MINUTE_MS,
  );
}

/** The Indian calendar date as YYYY-MM-DD. */
export function istDateKey(date: Date): string {
  return toIstFields(date).toISOString().slice(0, 10);
}

/** The most recent time a daily or weekly Indian schedule was due, up to `now`. */
export function lastDueAt(schedule: IstSchedule, now: Date = new Date()): Date {
  let due = atIstTime(now, schedule);
  while (
    due.getTime() > now.getTime() ||
    (schedule.weekday !== undefined && istWeekday(due) !== schedule.weekday)
  ) {
    due = new Date(due.getTime() - DAY_MS);
  }
  return due;
}

/** For messages people read, e.g. "25 Dec, 8:45 am IST". */
export function formatIst(date: Date): string {
  const text = new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIME_ZONE,
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
  return `${text} IST`;
}
