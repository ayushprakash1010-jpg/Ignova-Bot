import { nextWorkday, toLocalInputValue } from "./datetime";

it.each([
  ["Friday", "2026-12-25T18:00", "2026-12-28T09:30"],
  ["Saturday", "2026-12-26T08:00", "2026-12-28T09:30"],
  ["Monday", "2026-12-28T08:00", "2026-12-29T09:30"],
])("starts after %s on the next weekday", (_day, now, next) => {
  expect(toLocalInputValue(nextWorkday(new Date(now)))).toBe(next);
});
