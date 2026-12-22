import type { CalendarDay } from "../calendar/dates";

export const reportKey = "dagrapport";
export const reportPath = `/modules/${reportKey}`;

export function reportUrl(day: CalendarDay | string, options?: { entry?: string; add?: boolean; event?: string; result?: string }) {
  const query = new URLSearchParams({ day: day.toString() });
  if (options?.entry) query.set("entry", options.entry);
  if (options?.add) query.set("add", "1");
  if (options?.event) query.set("event", options.event);
  if (options?.result) query.set("result", options.result);
  return `${reportPath}?${query}`;
}
