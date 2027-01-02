import type { CalendarDay } from "../calendar/dates";
import { sharedAppUrl, type SharedAppView } from "../sharing/paths";

export const reportKey = "dagrapport";
export const reportPath = `/modules/${reportKey}`;
export const reportExportPath = `${reportPath}/export`;

export function reportUrl(day: CalendarDay | string, options?: {
  entry?: string; add?: boolean; fromPlanner?: boolean; event?: string; result?: string; shared?: SharedAppView;
}) {
  const query = new URLSearchParams({ day: day.toString() });
  if (options?.shared) return sharedAppUrl(options.shared.shareId, query);
  if (options?.entry) query.set("entry", options.entry);
  if (options?.add) query.set("add", "1");
  if (options?.event) query.set("event", options.event);
  if (options?.fromPlanner) query.set("from", "planner");
  if (options?.result) query.set("result", options.result);
  return `${reportPath}?${query}`;
}
