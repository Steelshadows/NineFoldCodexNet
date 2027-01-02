import { isUuid } from "../ids";
import {
  dayNumber, earliestOrdinal, fromDayNumber, latestOrdinal, localDateTime, millisecondsPerDay, type CalendarDateWindow,
} from "./dates";
import type { CalendarEvent, EventInput } from "./events";
import { repeatSlots, type RepeatRule } from "./repeat";

export interface DayRange {
  first: number;
  end: number;
}

export interface CalendarSeries {
  id: string;
  event: EventInput;
  rule: RepeatRule;
  revision: number;
  exclusions: DayRange[];
  plannedFrom?: number | null;
}

export function parseOccurrenceId(id: string) {
  const [seriesId, ordinal, extra] = id.split(".");
  if (!isUuid(seriesId) || !ordinal || extra !== undefined) return null;
  const day = Number(ordinal);
  return Number.isInteger(day) && String(day) === ordinal && day >= earliestOrdinal && day <= latestOrdinal
    ? { seriesId, day } : null;
}

export function eventAnchor(event: EventInput) {
  return event.startDay !== null ? event.startDay : dayNumber(localDateTime(event.startAt, event.timeZone).toPlainDate());
}

export function seriesEditorEvent(series: CalendarSeries): CalendarEvent {
  return {
    ...series.event, id: series.id, revision: series.revision,
    googleCalendar: null, googleDescription: null, googleCancelled: 0,
  };
}

function seriesSchedule(series: CalendarSeries) {
  const { event } = series;
  if (event.startDay !== null) return { anchor: event.startDay, startAt: null, duration: event.endDay - event.startDay };
  const wallTime = localDateTime(event.startAt, event.timeZone);
  const clock = wallTime.toPlainTime();
  const anchor = dayNumber(wallTime.toPlainDate());
  const clockMilliseconds = ((clock.hour * 60 + clock.minute) * 60 + clock.second) * 1000 + clock.millisecond;
  const offsetFormat = new Intl.DateTimeFormat("en-US", { timeZone: event.timeZone, timeZoneName: "longOffset" });
  const offsetAt = (instant: number) => {
    const offset = offsetFormat.formatToParts(instant).find((part) => part.type === "timeZoneName")?.value;
    if (offset === "GMT") return 0;
    const parts = offset?.match(/^GMT([+-])(\d{2}):(\d{2})(?::(\d{2}))?$/);
    if (!parts) return null;
    const seconds = Number(parts[2]) * 3600 + Number(parts[3]) * 60 + Number(parts[4] ?? 0);
    return (parts[1] === "-" ? -seconds : seconds) * 1000;
  };
  const localDay = (instant: number) => {
    const offset = offsetAt(instant);
    return offset === null ? dayNumber(localDateTime(instant, event.timeZone).toPlainDate())
      : Math.floor((instant + offset) / millisecondsPerDay);
  };
  const startAt = (day: number) => {
    if (day === anchor) return event.startAt;
    const wall = day * millisecondsPerDay + clockMilliseconds;
    const before = offsetAt(wall - 2 * millisecondsPerDay);
    const after = offsetAt(wall + 2 * millisecondsPerDay);
    // Let Temporal resolve dates near offset changes, including skipped and ambiguous clock times.
    if (before !== null && before === after && offsetAt(wall - before) === before) return wall - before;
    return fromDayNumber(day).toPlainDateTime(clock).toZonedDateTime(event.timeZone).epochMilliseconds;
  };
  return { anchor, startAt, localDay, duration: event.endAt - event.startAt };
}

function matchingSlots(
  series: CalendarSeries, schedule: ReturnType<typeof seriesSchedule>, window: CalendarDateWindow,
): DayRange {
  const min = schedule.anchor;
  const max = series.rule.lastDay + 1;
  if (!schedule.startAt) return {
    first: Math.max(min, window.firstDay === null ? min : window.firstDay - schedule.duration + 1),
    end: Math.min(max, window.endDay ?? max),
  };
  if (window.firstAt !== null && window.endAt !== null && window.firstAt >= window.endAt) return { first: min, end: min };
  const { startAt, localDay } = schedule;
  const slotAtOrAfter = (instant: number) => {
    let day = localDay(instant);
    while (startAt(day - 1) >= instant) day--;
    while (startAt(day) < instant) day++;
    return day;
  };
  return {
    first: Math.max(min, window.firstAt === null ? min : slotAtOrAfter(window.firstAt - schedule.duration + 1)),
    end: Math.min(max, window.endAt === null ? max : slotAtOrAfter(window.endAt)),
  };
}

function availableRanges(days: DayRange, exclusions: DayRange[]) {
  // Subtract whole ranges so skipping years does not require walking each occurrence.
  const available: DayRange[] = [];
  let first = days.first;
  for (const skip of exclusions) {
    if (skip.end <= first) continue;
    if (skip.first >= days.end) break;
    if (first < skip.first) available.push({ first, end: skip.first });
    first = skip.end;
  }
  if (first < days.end) available.push({ first, end: days.end });
  return available;
}

function* availableSlots(series: CalendarSeries, anchor: number, days: DayRange, reverse = false) {
  const available = availableRanges(days, series.exclusions);
  if (reverse) available.reverse();
  for (const range of available) yield* repeatSlots(anchor, series.rule, range.first, range.end, reverse);
}

function occurrence(series: CalendarSeries, schedule: ReturnType<typeof seriesSchedule>, day: number): CalendarEvent {
  const base = { ...seriesEditorEvent(series), background: series.event.backgroundDays?.[day] ?? series.event.background, id: `${series.id}.${day}`, repeat: { seriesId: series.id, day } };
  if (!schedule.startAt) return {
    ...base, startDay: day, endDay: day + schedule.duration, startAt: null, endAt: null, timeZone: null,
  };
  const startAt = schedule.startAt(day);
  return {
    ...base, startDay: null, endDay: null, startAt, endAt: startAt + schedule.duration, timeZone: series.event.timeZone!,
  };
}

export function seriesOccurrence(series: CalendarSeries, day: number) {
  const schedule = seriesSchedule(series);
  const eligible = availableSlots(series, schedule.anchor, { first: day, end: day + 1 }).next().value;
  return eligible === undefined ? null : occurrence(series, schedule, day);
}

export function expandSeries(series: CalendarSeries, window: CalendarDateWindow) {
  const schedule = seriesSchedule(series);
  const range = matchingSlots(series, schedule, window);
  return Array.from(availableSlots(series, schedule.anchor, range), (day) => occurrence(series, schedule, day));
}

export function exclusionsForWindow(series: CalendarSeries, window: CalendarDateWindow, protectedDays?: number[]) {
  const schedule = seriesSchedule(series);
  const range = matchingSlots(series, schedule, window);
  if (protectedDays && series.plannedFrom != null) {
    range.end = Math.min(range.end, series.plannedFrom);
    if (range.end <= range.first) return [];
  }
  if (!protectedDays?.length) {
    return availableSlots(series, schedule.anchor, range).next().done ? [] : [range];
  }
  const exclusions = [...series.exclusions, ...protectedDays.map((day) => ({ first: day, end: day + 1 }))]
    .sort((a, b) => a.first - b.first);
  return availableRanges(range, exclusions)
    .filter(({ first, end }) => !repeatSlots(schedule.anchor, series.rule, first, end).next().done);
}

export function adjacentSeriesDay(
  series: CalendarSeries, window: CalendarDateWindow, boundary: number, zone: string, before: boolean,
) {
  const schedule = seriesSchedule(series);
  const range = matchingSlots(series, schedule, window);
  const slot = availableSlots(series, schedule.anchor, range, before).next().value;
  if (slot === undefined) return null;
  const event = occurrence(series, schedule, slot);
  const day = event.startDay !== null ? (before ? event.endDay - 1 : event.startDay)
    : dayNumber(localDateTime(before ? event.endAt - 1 : event.startAt, zone).toPlainDate());
  return before ? Math.min(day, boundary - 1) : Math.max(day, boundary);
}
