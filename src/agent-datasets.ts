import { dayNumber, fromDayNumber, parseCalendarDay, type CalendarDay } from "./calendar/dates";
import { listCalendarEvents } from "./calendar/events";
import { calendarKey } from "./calendar/paths";
import { reportKey } from "./dagrapport/paths";
import { listReportSpoonTotals } from "./dagrapport/store";
import { listsKey, type ListItem } from "./lists/model";
import { getAppearance } from "./preferences";

interface DateRange { first: CalendarDay; end: CalendarDay }
interface Dataset {
  id: string;
  label: string;
  app?: string;
  dates: boolean;
  fields: string;
  read: (db: D1Database, owner: string, range: DateRange | null) => Promise<unknown>;
}

export const datasets: readonly Dataset[] = [
  {
    id: "calendar", label: "Calendar appointments", app: calendarKey, dates: true,
    fields: "events with title, start, end and allDay. All-day ends are exclusive. Timed dates use UTC.",
    async read(db, owner, range) {
      if (!range) return [];
      const events = await listCalendarEvents(db, owner, range.first, range.end, "UTC");
      return {
        events: events.slice(0, 500).map(({ title, startDay, endDay, startAt, endAt }) => startDay !== null
          ? { title, allDay: true, start: fromDayNumber(startDay).toString(), end: fromDayNumber(endDay).toString() }
          : { title, allDay: false, start: new Date(startAt).toISOString(), end: new Date(endAt).toISOString() }),
        truncated: events.length > 500,
      };
    },
  },
  {
    id: "spoon-balance", label: "Dagrapport spoon balance", app: reportKey, dates: true,
    fields: "Rows with day, actualSpoons and spoonsLeft. Days without a value are absent. Positive actuals are expended and negative actuals are recovered.",
    async read(db, owner, range) {
      if (!range) return [];
      const sums = await listReportSpoonTotals(db, owner, dayNumber(range.first), dayNumber(range.end));
      return [...sums].sort(([a], [b]) => a - b).map(([day, actualSpoons]) => ({
        day: fromDayNumber(day).toString(), actualSpoons, spoonsLeft: 12 - actualSpoons,
      }));
    },
  },
  {
    id: "tasks", label: "Tasks in your own lists", app: listsKey, dates: false,
    fields: "lists with title, checklist, priority and items with text and checked. Includes lists you own.",
    async read(db, owner) {
      const { results } = await db.prepare(`
        SELECT title, checklist, priority, items FROM lists WHERE owner_id = ? ORDER BY updated_at DESC, id LIMIT 101
      `).bind(owner).all<{ title: string; checklist: number; priority: number; items: string }>();
      return {
        lists: results.slice(0, 100).map(({ title, checklist, priority, items }) => ({
          title, checklist: Boolean(checklist), priority: Boolean(priority),
          items: (JSON.parse(items) as ListItem[]).map(({ text, checked }) => ({ text, checked })),
        })),
        truncated: results.length > 100,
      };
    },
  },
  {
    id: "preferences", label: "Appearance preferences", dates: false,
    fields: "Theme and wallpaper values.",
    read: getAppearance,
  },
];

export function agentOperation(query: URLSearchParams) {
  const dataset = datasets.find(({ id }) => id === query.get("datarequest"));
  if (!dataset || [...query.keys()].some((key) => !["datarequest", "addinf1", "addinf2"].includes(key)
    || query.getAll(key).length !== 1)) return null;
  if (!dataset.dates) return query.has("addinf1") || query.has("addinf2") ? null : { dataset, range: null };
  const first = parseCalendarDay(query.get("addinf1"));
  const last = parseCalendarDay(query.get("addinf2"));
  if (!first || !last) return null;
  const days = dayNumber(last) - dayNumber(first);
  return days >= 0 && days < 31 ? { dataset, range: { first, end: last.add({ days: 1 }) } } : null;
}
