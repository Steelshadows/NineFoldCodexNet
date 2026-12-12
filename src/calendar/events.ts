import {
  dayNumber, fromDayNumber, localDateTime, localInstant, parseCalendarDay, startOfDay, type CalendarDay,
} from "./dates";

export const eventLimits = { title: 120, location: 160, notes: 2000 };

export type EventRange =
  | { startDay: number; endDay: number; startAt: null; endAt: null; timeZone: null }
  | { startDay: null; endDay: null; startAt: number; endAt: number; timeZone: string };

type EventContent = EventRange & { title: string; location: string };
type EventInput = EventContent & { notes: string };
export type EventSummary = EventContent & { id: string; googleCalendar: string | null };
export type CalendarEvent = EventInput & {
  id: string;
  revision: number;
  googleCalendar: string | null;
  googleDescription: string | null;
  googleCancelled: number;
};

export interface EventFields {
  title: string;
  location: string;
  notes: string;
  allDay: boolean;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
}

const eventColumns = `
  id, title, location, start_day AS startDay, end_day AS endDay,
  start_at AS startAt, end_at AS endAt, time_zone AS timeZone, google_calendar_name AS googleCalendar
`;

export async function listCalendarEvents(db: D1Database, owner: string, first: CalendarDay, end: CalendarDay, zone: string) {
  const result = await db.prepare(`
    SELECT ${eventColumns} FROM calendar_events
    WHERE owner_id = ? AND google_cancelled = 0 AND start_day < ? AND end_day > ?
    UNION ALL
    SELECT ${eventColumns} FROM calendar_events
    WHERE owner_id = ? AND google_cancelled = 0 AND start_at < ? AND end_at > ?
  `).bind(owner, dayNumber(end), dayNumber(first), owner, startOfDay(end, zone), startOfDay(first, zone))
    .all<EventSummary>();
  return result.results;
}

export async function adjacentEventDay(
  db: D1Database, owner: string, boundary: CalendarDay, timeZone: string, direction: "from" | "before",
) {
  const earlier = direction === "before";
  const day = dayNumber(boundary);
  const instant = startOfDay(boundary, timeZone);
  const row = await db.prepare(`
    SELECT
      (SELECT ${earlier ? "MAX(end_day) - 1" : "MIN(start_day)"} FROM calendar_events
        WHERE owner_id = ? AND google_cancelled = 0 AND ${earlier ? "start_day < ?" : "end_day > ?"}) AS allDay,
      (SELECT ${earlier ? "MAX(end_at) - 1" : "MIN(start_at)"} FROM calendar_events
        WHERE owner_id = ? AND google_cancelled = 0 AND ${earlier ? "start_at < ?" : "end_at > ?"}) AS timed
  `).bind(owner, day, owner, instant).first<{ allDay: number | null; timed: number | null }>();
  const dates: number[] = [];
  if (row?.allDay != null) dates.push(earlier ? Math.min(row.allDay, day - 1) : Math.max(row.allDay, day));
  if (row?.timed != null) {
    const nearest = earlier ? Math.min(row.timed, instant - 1) : Math.max(row.timed, instant);
    dates.push(dayNumber(localDateTime(nearest, timeZone).toPlainDate()));
  }
  if (!dates.length) return null;
  const nearest = earlier ? Math.max(...dates) : Math.min(...dates);
  return parseCalendarDay(fromDayNumber(nearest).toString());
}

export function getCalendarEvent(db: D1Database, owner: string, id: string) {
  return db.prepare(`
    SELECT ${eventColumns}, notes, revision, google_description AS googleDescription, google_cancelled AS googleCancelled
    FROM calendar_events WHERE owner_id = ? AND id = ?
  `)
    .bind(owner, id).first<CalendarEvent>();
}

function eventValues(event: EventInput) {
  return [event.title, event.location, event.notes, event.startDay, event.endDay, event.startAt, event.endAt, event.timeZone];
}

export async function createCalendarEvent(db: D1Database, owner: string, id: string, event: EventInput) {
  const result = await db.prepare(`
    INSERT INTO calendar_events (owner_id, id, title, location, notes, start_day, end_day, start_at, end_at, time_zone)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(owner_id, id) DO NOTHING
  `).bind(owner, id, ...eventValues(event)).run();
  return result.meta.changes === 1;
}

export async function updateCalendarEvent(db: D1Database, owner: string, current: CalendarEvent, event: EventInput) {
  const result = await db.prepare(`
    UPDATE calendar_events
    SET title = ?, location = ?, notes = ?, start_day = ?, end_day = ?, start_at = ?, end_at = ?, time_zone = ?,
      revision = revision + 1
    WHERE owner_id = ? AND id = ? AND revision = ? AND google_calendar_id IS NULL
  `).bind(...eventValues(event), owner, current.id, current.revision).run();
  return result.meta.changes === 1;
}

export function validCalendarNotes(notes: string) {
  return notes.length <= eventLimits.notes && !notes.includes("\0");
}

export async function saveGoogleEventNotes(db: D1Database, owner: string, event: CalendarEvent, notes: string) {
  const result = await db.prepare(`
    UPDATE calendar_events SET notes = ?, revision = revision + 1
    WHERE owner_id = ? AND id = ? AND revision = ? AND google_calendar_id IS NOT NULL
  `).bind(notes, owner, event.id, event.revision).run();
  return result.meta.changes === 1;
}

export async function deleteCalendarEvent(db: D1Database, owner: string, event: CalendarEvent) {
  const removed = await db.prepare(`
    DELETE FROM calendar_events WHERE owner_id = ? AND id = ? AND revision = ? RETURNING id
  `).bind(owner, event.id, event.revision).first<{ id: string }>();
  return removed !== null;
}

export function eventFields(day: CalendarDay, event?: CalendarEvent): EventFields {
  const defaults = {
    title: "", location: "", notes: "", allDay: false,
    startDate: day.toString(), endDate: day.toString(), startTime: "09:00", endTime: "10:00",
  };
  if (!event) return defaults;
  const text = { title: event.title, location: event.location, notes: event.notes };
  if (event.startDay !== null) {
    return {
      ...defaults, ...text, allDay: true,
      startDate: fromDayNumber(event.startDay).toString(), endDate: fromDayNumber(event.endDay - 1).toString(),
    };
  }
  const start = localDateTime(event.startAt, event.timeZone);
  const end = localDateTime(event.endAt, event.timeZone);
  return {
    ...defaults, ...text, startDate: start.toPlainDate().toString(), endDate: end.toPlainDate().toString(),
    startTime: start.toPlainTime().toString({ smallestUnit: "minute" }),
    endTime: end.toPlainTime().toString({ smallestUnit: "minute" }),
  };
}

export function readEventFields(form: FormData): EventFields {
  const field = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value.trim() : "";
  };
  return {
    title: field("title"), location: field("location"), notes: field("notes"), allDay: form.get("all-day") === "yes",
    startDate: field("start-date"), endDate: field("end-date"), startTime: field("start-time"), endTime: field("end-time"),
  };
}

export function validateEvent(fields: EventFields, timeZone: string): { event: EventInput } | { error: string } {
  const { title, location, notes } = fields;
  const control = /[\x00-\x1f\x7f]/;
  if (!title || title.length > eventLimits.title || control.test(title)) {
    return { error: `Enter a title of 1 to ${eventLimits.title} characters.` };
  }
  if (location.length > eventLimits.location || control.test(location) || !validCalendarNotes(notes)) {
    return { error: "Enter a shorter location or notes using plain text." };
  }
  const start = parseCalendarDay(fields.startDate);
  const end = parseCalendarDay(fields.endDate);
  if (!start || !end) return { error: "Choose a valid start and end date." };
  if (fields.allDay) {
    const startDay = dayNumber(start);
    const lastDay = dayNumber(end);
    if (lastDay < startDay) return { error: "Choose a last day on or after the start date." };
    return { event: { title, location, notes, startDay, endDay: lastDay + 1, startAt: null, endAt: null, timeZone: null } };
  }
  const startAt = localInstant(start, fields.startTime, timeZone);
  const endAt = localInstant(end, fields.endTime, timeZone);
  if (startAt === null || endAt === null) return { error: "Choose valid start and end times in the shown time zone." };
  if (endAt <= startAt) return { error: "The end must be after the start." };
  return { event: { title, location, notes, startAt, endAt, timeZone, startDay: null, endDay: null } };
}
