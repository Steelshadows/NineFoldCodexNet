import { accountAppGrants } from "../app-access";
import { reportKey } from "../dagrapport/paths";
import { listReportSpoonTotals } from "../dagrapport/store";
import { isUuid } from "../ids";
import type { ModuleRequest } from "../modules";
import { redirect } from "../pages";
import type { SharedAppView } from "../sharing/paths";
import { getCompanionShare } from "../sharing/store";
import { handleCalendarClear } from "./clear";
import { calendarTimeZone, dayNumber, fromDayNumber, localDateTime, parseCalendarDay, parseTimeZone, todayIn, type CalendarDay } from "./dates";
import {
  createCalendarEvent, deleteCalendarEvent, eventFields, getCalendarEvent, listCalendarEvents,
  readEventFields, saveGoogleEventNotes, updateCalendarEvent, validCalendarNotes, validateEvent,
} from "./events";
import { handleGoogleImport } from "./google-import";
import {
  calendarOverview, calendarProblem, calendarSpoonOverview, calendarUrl, confirmEventRemoval, eventEditor, googleEventDetails, recurringEventDetails,
  sharedCalendarEvent,
} from "./pages";
import { calendarKey, calendarPath, clearCalendarPath } from "./paths";
import { readRepeatFields, repeatFields, validateRepeat } from "./repeat";
import { eventAnchor, parseOccurrenceId, seriesEditorEvent, seriesOccurrence } from "./series";
import {
  createCalendarSeries, deleteCalendarSeries, excludeCalendarOccurrence, getCalendarSeries, updateCalendarSeries,
} from "./series-store";
import { allSources, listCalendarSources, sourceFilter } from "./sources";

const notices = new Map([
  ["added", "Event added."],
  ["saved", "Event saved."],
  ["removed", "Event removed."],
  ["series-added", "Series added."],
  ["series-saved", "Series saved."],
  ["series-removed", "Series removed."],
  ["cleared", "Matching events removed."],
  ["empty", "No events matched the removal filters."],
]);
const conflict = "This event changed on another device. Open it again before saving.";

async function saveSeries(
  context: ModuleRequest, day: CalendarDay, deviceZone: string, form: FormData,
  operation: "background" | "update-series" | "remove-series" | "remove-occurrence",
) {
  const { request, env: { DB: db }, session: { userId } } = context;
  const source = sourceFilter(request);
  const id = form.get("id");
  const occurrence = (operation === "remove-occurrence" || operation === "background") && typeof id === "string" ? parseOccurrenceId(id) : null;
  const seriesId = occurrence?.seriesId ?? id;
  const series = isUuid(seriesId) ? await getCalendarSeries(db, userId, seriesId) : null;
  if (!series) return calendarProblem(context, day, "Series not found.", 404);
  if (form.get("revision") !== String(series.revision)) return calendarProblem(context, day, conflict, 409);

  if (operation === "background") {
    if (!occurrence || !seriesOccurrence(series, occurrence.day)) return calendarProblem(context, day, "Event not found.", 404);
    const backgroundDays = { ...series.event.backgroundDays, [occurrence.day]: Number(form.get("background") === "yes") };
    if (!await updateCalendarSeries(db, userId, series, { ...series.event, backgroundDays }, series.rule)) {
      return calendarProblem(context, day, conflict, 409);
    }
    return redirect(calendarUrl(day, { source, change: "saved" }));
  }
  if (operation === "remove-series") {
    if (!await deleteCalendarSeries(db, userId, series)) return calendarProblem(context, day, conflict, 409);
    return redirect(calendarUrl(day, { source, change: "series-removed" }));
  }
  if (operation === "remove-occurrence") {
    if (!occurrence || !seriesOccurrence(series, occurrence.day)) return calendarProblem(context, day, "Event not found.", 404);
    if (!await excludeCalendarOccurrence(db, userId, series, occurrence.day)) return calendarProblem(context, day, conflict, 409);
    return redirect(calendarUrl(day, { source, change: "removed" }));
  }

  const inputs = readEventFields(form);
  const recurrence = readRepeatFields(form);
  const editor = { fields: recurrence, editSeries: true };
  const template = seriesEditorEvent(series);
  const zone = template.timeZone ?? parseTimeZone(form.get("time-zone")) ?? deviceZone;
  const result = validateEvent(inputs, zone);
  if ("error" in result) return eventEditor(context, day, zone, series.id, inputs, template, result.error, editor);
  const validation = validateRepeat(recurrence, eventAnchor(result.event));
  if ("error" in validation || !validation.rule) {
    const error = "error" in validation ? validation.error : "Choose a frequency for this series.";
    return eventEditor(context, day, zone, series.id, inputs, template, error, editor);
  }
  result.event.backgroundDays = series.event.backgroundDays;
  if (!await updateCalendarSeries(db, userId, series, result.event, validation.rule)) {
    return calendarProblem(context, day, conflict, 409);
  }
  return redirect(calendarUrl(day, { source, change: "series-saved" }));
}

async function saveEvent(context: ModuleRequest, day: CalendarDay, deviceZone: string) {
  const { request, env: { DB: db }, session: { userId } } = context;
  const form = await request.formData();
  const id = form.get("id");
  const operation = form.get("operation");
  if (operation === "background" || operation === "update-series" || operation === "remove-series" || operation === "remove-occurrence") {
    return saveSeries(context, day, deviceZone, form, operation);
  }
  if (!isUuid(id) || (operation !== "create" && operation !== "update" && operation !== "remove")) {
    return calendarProblem(context, day, "Choose an event and an action.", 400);
  }

  const current = operation === "create" ? null : await getCalendarEvent(db, userId, id);
  if (operation !== "create" && !current) {
    return calendarProblem(context, day, "Event not found.", 404);
  }
  const source = sourceFilter(request);
  if (current && form.get("revision") !== String(current.revision)) {
    return calendarProblem(context, day, conflict, 409);
  }
  if (operation === "remove" && current) {
    if (!await deleteCalendarEvent(db, userId, current)) return calendarProblem(context, day, conflict, 409);
    return redirect(calendarUrl(day, { source, change: "removed" }));
  }

  if (current?.googleCalendar) {
    const value = form.get("notes");
    const notes = typeof value === "string" ? value.trim() : "";
    if (typeof value !== "string" || !validCalendarNotes(notes)) {
      return googleEventDetails(context, day, current, notes, "Enter shorter personal notes using plain text.");
    }
    if (!await saveGoogleEventNotes(db, userId, current, notes, Number(form.get("background") === "yes"))) return calendarProblem(context, day, conflict, 409);
    return redirect(calendarUrl(day, { source, change: "saved" }));
  }

  const fields = readEventFields(form);
  const repeating = operation === "create" ? { fields: readRepeatFields(form) } : undefined;
  const eventZone = current?.timeZone ?? parseTimeZone(form.get("time-zone")) ?? deviceZone;
  const result = validateEvent(fields, eventZone);
  if ("error" in result) return eventEditor(context, day, eventZone, id, fields, current ?? undefined, result.error, repeating);
  const { event } = result;
  const eventDay = event.startDay !== null ? fromDayNumber(event.startDay)
    : localDateTime(event.startAt, deviceZone).toPlainDate();
  const destination = parseCalendarDay(eventDay.toString()) ?? day;
  const nextSource = operation === "create" && source !== "ninefold" ? "" : source;
  if (repeating) {
    const validation = validateRepeat(repeating.fields, eventAnchor(event));
    if ("error" in validation) return eventEditor(context, day, eventZone, id, fields, undefined, validation.error, repeating);
    if (validation.rule) {
      if (!await createCalendarSeries(db, userId, id, event, validation.rule)) {
        return redirect(calendarUrl(day, { series: id, source: nextSource }));
      }
      return redirect(calendarUrl(destination, { source: nextSource, change: "series-added" }));
    }
  }
  if (current) {
    if (!await updateCalendarEvent(db, userId, current, event)) return calendarProblem(context, day, conflict, 409);
  } else if (!await createCalendarEvent(db, userId, id, event)) {
    return redirect(calendarUrl(day, { event: id, source: nextSource }));
  }
  return redirect(calendarUrl(destination, { source: nextSource, change: current ? "saved" : "added" }));
}

async function readCalendar(context: ModuleRequest, query: URLSearchParams, shared?: SharedAppView) {
  const { request, env: { DB: db }, session } = context;
  const ownerId = shared?.ownerId ?? session.userId;
  const timeZone = calendarTimeZone(request);
  const today = todayIn(timeZone);
  const day = parseCalendarDay(query.get("day")) ?? today;
  const seriesId = query.get("series");
  if (!shared && seriesId !== null) {
    const series = isUuid(seriesId) ? await getCalendarSeries(db, ownerId, seriesId) : null;
    if (!series) return calendarProblem(context, day, "Series not found.", 404);
    const event = seriesEditorEvent(series);
    if (query.get("remove") === "1") return confirmEventRemoval(context, day, event, true);
    return eventEditor(context, day, timeZone, series.id, eventFields(day, event), event, "", {
      fields: repeatFields(series.rule), editSeries: true,
    });
  }
  const id = query.get("event");
  if (!shared && id === "new") return eventEditor(context, day, timeZone, crypto.randomUUID(), eventFields(day));
  if (id !== null) {
    const event = await getCalendarEvent(db, ownerId, id);
    if (!event) return calendarProblem(context, day, "Event not found.", 404, shared);
    if (shared) return sharedCalendarEvent(context, day, event, shared);
    if (query.get("remove") === "1") return confirmEventRemoval(context, day, event);
    if (event.repeat) return recurringEventDetails(context, day, event, event.repeat.seriesId);
    if (event.googleCalendar) return googleEventDetails(context, day, event);
    return eventEditor(context, day, timeZone, event.id, eventFields(day, event), event);
  }

  const month = day.with({ day: 1 });
  const end = month.add({ months: 1 });
  const reportShareId = shared ? await getCompanionShare(db, session.userId, shared.shareId, reportKey) : null;
  const grants = shared ? null : await accountAppGrants(db, ownerId);
  const canViewSpoons = Boolean(reportShareId || (grants?.has(calendarKey) && grants.has(reportKey)));
  if (query.get("view") === "spoons") {
    if (!canViewSpoons) {
      const message = shared ? "This view requires Calendar and Dagrapport shares from the same account."
        : "Dagrapport access is required to see spoon totals.";
      return calendarProblem(context, day, message, 403, shared);
    }
    const totals = await listReportSpoonTotals(db, ownerId, dayNumber(month), dayNumber(end));
    return calendarSpoonOverview(context, day, today, timeZone, totals, {
      shared, source: shared ? "" : sourceFilter(request), reportShareId,
    });
  }

  const sources = shared ? [] : await listCalendarSources(db, ownerId);
  const selected = sources.find((option) => option.value === sourceFilter(request)) ?? allSources;
  const events = await listCalendarEvents(db, ownerId, month, end, timeZone, { source: selected.source });
  const notice = shared ? "" : notices.get(query.get("change") ?? "") ?? "";
  return calendarOverview(context, day, today, timeZone, events, notice, {
    shared, source: selected.value, sources, canViewSpoons,
  });
}

export function readSharedCalendar(context: ModuleRequest, shared: SharedAppView) {
  return readCalendar(context, new URL(context.request.url).searchParams, shared);
}

export async function handleCalendar(context: ModuleRequest) {
  const { request } = context;
  const url = new URL(request.url);
  if (url.pathname === clearCalendarPath || (url.pathname === calendarPath && request.method === "POST")) {
    const zone = calendarTimeZone(request);
    const day = parseCalendarDay(url.searchParams.get("day")) ?? todayIn(zone);
    return url.pathname === clearCalendarPath ? handleCalendarClear(context, day, zone) : saveEvent(context, day, zone);
  }
  return url.pathname === calendarPath ? readCalendar(context, url.searchParams) : handleGoogleImport(context, url);
}
