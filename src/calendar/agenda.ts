import { dayNumber, startOfDay, type CalendarDay } from "./dates";
import type { EventSummary } from "./events";

export function calendarDayWindow(day: CalendarDay, timeZone: string) {
  return {
    ordinal: dayNumber(day),
    start: startOfDay(day, timeZone),
    end: startOfDay(day.add({ days: 1 }), timeZone),
  };
}

export type CalendarDayWindow = ReturnType<typeof calendarDayWindow>;

export function eventOccursOnDay(event: EventSummary, day: CalendarDayWindow) {
  return event.startDay !== null ? event.startDay <= day.ordinal && event.endDay > day.ordinal
    : day.start < day.end && event.startAt < day.end && event.endAt > day.start;
}

export function eventsOnDay(events: readonly EventSummary[], day: CalendarDayWindow) {
  return events.filter((event) => eventOccursOnDay(event, day))
    .sort((a, b) => (a.startAt ?? Number.MIN_SAFE_INTEGER) - (b.startAt ?? Number.MIN_SAFE_INTEGER)
      || a.title.localeCompare(b.title));
}

export function agendaClock(timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}

export function agendaTime(event: EventSummary, day: CalendarDayWindow, clock: Intl.DateTimeFormat) {
  if (event.startDay !== null) return "All day";
  if (event.startAt < day.start && event.endAt > day.end) return "Continues all day";
  const end = event.endAt === day.end ? "midnight" : clock.format(event.endAt);
  if (event.startAt < day.start) return `Until ${end}`;
  const start = clock.format(event.startAt);
  return event.endAt > day.end ? `From ${start} · continues` : `${start}–${end}`;
}
