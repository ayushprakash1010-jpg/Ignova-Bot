const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DDTHH:mm" in local time: the value format of datetime-local inputs. */
export function toLocalInputValue(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** The local calendar day of a moment, as "YYYY-MM-DD". */
export function localDateKey(value: string | Date): string {
  const date = new Date(value);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Weekday, date and time in the viewer's locale and time zone. */
export function formatWhen(value: string | Date): string {
  return new Date(value).toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** The next weekday at 09:30 local time: a start when no free time is known. */
export function nextWorkday(now: Date): Date {
  const slot = new Date(now);
  do {
    slot.setDate(slot.getDate() + 1);
  } while (slot.getDay() === 0 || slot.getDay() === 6);
  slot.setHours(9, 30, 0, 0);
  return slot;
}
