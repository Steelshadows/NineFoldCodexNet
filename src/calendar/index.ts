import { isUuid } from "../ids";
import type { ModuleRequest } from "../modules";
import { redirect } from "../pages";
import { calendarTimeZone, fromDayNumber, localDateTime, parseCalendarDay, parseTimeZone, todayIn, type CalendarDay } from "./dates";
import {
  createCalendarEvent, deleteCalendarEvent, eventFields, getCalendarEvent, listCalendarEvents,
  readEventFields, saveGoogleEventNotes, updateCalendarEvent, validCalendarNotes, validateEvent,
} from "./events";
import { calendarOverview, calendarProblem, calendarUrl, confirmEventRemoval, eventEditor, googleEventDetails, sharedCalendarEvent } from "./pages";
import { handleGoogleImport } from "./google-import";
import { calendarPath } from "./paths";
import type { SharedAppView } from "../sharing/paths";

async function saveEvent(context: ModuleRequest, day: CalendarDay, deviceZone: string) {
  const { request, env: { DB: db }, session: { userId } } = context;
  const form = await request.formData();
  const id = form.get("id");
  const operation = form.get("operation");
  if (!isUuid(id) || (operation !== "create" && operation !== "update" && operation !== "remove")) {
    return calendarProblem(context, day, "Choose an event and an action.", 400);
  }

  const current = operation === "create" ? null : await getCalendarEvent(db, userId, id);
  if (operation !== "create" && !current) {
    return calendarProblem(context, day, "Event not found.", 404);
  }
  const conflict = "This event changed on another device. Open it again before saving.";
  if (current && form.get("revision") !== String(current.revision)) {
    return calendarProblem(context, day, conflict, 409);
  }
  if (operation === "remove" && current) {
    if (!await deleteCalendarEvent(db, userId, current)) return calendarProblem(context, day, conflict, 409);
    return redirect(calendarUrl(day, { change: "removed" }));
  }

  if (current?.googleCalendar) {
    const value = form.get("notes");
    const notes = typeof value === "string" ? value.trim() : "";
    if (typeof value !== "string" || !validCalendarNotes(notes)) {
      return googleEventDetails(context, day, current, notes, "Enter shorter personal notes using plain text.");
    }
    if (!await saveGoogleEventNotes(db, userId, current, notes)) return calendarProblem(context, day, conflict, 409);
    return redirect(calendarUrl(day, { change: "saved" }));
  }

  const fields = readEventFields(form);
  const eventZone = current?.timeZone ?? parseTimeZone(form.get("time-zone")) ?? deviceZone;
  const result = validateEvent(fields, eventZone);
  if ("error" in result) return eventEditor(context, day, eventZone, id, fields, current ?? undefined, result.error);
  const { event } = result;
  if (current) {
    if (!await updateCalendarEvent(db, userId, current, event)) return calendarProblem(context, day, conflict, 409);
  } else if (!await createCalendarEvent(db, userId, id, event)) {
    return redirect(calendarUrl(day, { event: id }));
  }
  const eventDay = event.startDay !== null ? fromDayNumber(event.startDay)
    : localDateTime(event.startAt, deviceZone).toPlainDate();
  return redirect(calendarUrl(parseCalendarDay(eventDay.toString()) ?? day, { change: current ? "saved" : "added" }));
}

async function readCalendar(context: ModuleRequest, query: URLSearchParams, shared?: SharedAppView) {
  const { request, env: { DB: db }, session } = context;
  const ownerId = shared?.ownerId ?? session.userId;
  const timeZone = calendarTimeZone(request);
  const today = todayIn(timeZone);
  const day = parseCalendarDay(query.get("day")) ?? today;
  const id = query.get("event");
  if (!shared && id === "new") return eventEditor(context, day, timeZone, crypto.randomUUID(), eventFields(day));
  if (id !== null) {
    const event = isUuid(id) ? await getCalendarEvent(db, ownerId, id) : null;
    if (!event) return calendarProblem(context, day, "Event not found.", 404, shared);
    if (shared) return sharedCalendarEvent(context, day, event, shared);
    if (query.get("remove") === "1") return confirmEventRemoval(context, day, event);
    if (event.googleCalendar) return googleEventDetails(context, day, event);
    return eventEditor(context, day, timeZone, event.id, eventFields(day, event), event);
  }

  const month = day.with({ day: 1 });
  const events = await listCalendarEvents(db, ownerId, month, month.add({ months: 1 }), timeZone);
  const change = shared ? null : query.get("change");
  const notice = change === "added" ? "Event added." : change === "saved" ? "Event saved."
    : change === "removed" ? "Event removed." : "";
  return calendarOverview(context, day, today, timeZone, events, notice, shared);
}

export function readSharedCalendar(context: ModuleRequest, shared: SharedAppView) {
  return readCalendar(context, new URL(context.request.url).searchParams, shared);
}

export async function handleCalendar(context: ModuleRequest) {
  const { request } = context;
  const url = new URL(request.url);
  if (url.pathname !== calendarPath) return handleGoogleImport(context, url);
  if (request.method === "POST") {
    const zone = calendarTimeZone(request);
    return saveEvent(context, parseCalendarDay(url.searchParams.get("day")) ?? todayIn(zone), zone);
  }
  return readCalendar(context, url.searchParams);
}
