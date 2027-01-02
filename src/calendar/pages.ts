import { reportUrl } from "../dagrapport/paths";
import type { ModuleRequest } from "../modules";
import { escape, page } from "../pages";
import { sharedViewHeading } from "../sharing/pages";
import { sharedAppUrl, sharedAppViewPath, type SharedAppView } from "../sharing/paths";
import { spoonQuantity } from "../spoon-planner/fields";
import { agendaClock, agendaTime, calendarDayWindow, eventsOnDay } from "./agenda";
import {
  dateForLabel, dayNumber, earliestDay, fromDayNumber, latestDay, parseCalendarDay, startOfDay, type CalendarDay,
} from "./dates";
import { eventFields, eventLimits, type CalendarEvent, type EventFields, type EventSummary } from "./events";
import { calendarPath, clearCalendarUrl, googleImportPath } from "./paths";
import { noRepeat, type RepeatFields } from "./repeat";
import { repeatControls } from "./repeat-fields";
import { sourceFilter, type CalendarSourceOption } from "./sources";

const monthFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long", year: "numeric" });
const dayFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });
const fullDayFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric",
});
const weekDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const dailySpoonBudget = 12;
const netSpoonFormat = new Intl.NumberFormat("en-GB", { useGrouping: false });
const balanceBands = [
  { minimum: 6, color: "green", label: "6+" },
  { minimum: 4, color: "yellow", label: "4–5" },
  { minimum: 2, color: "orange", label: "2–3" },
  { minimum: 0, color: "red", label: "0–1" },
  { minimum: -Infinity, color: "over", label: "Below 0" },
];

interface CalendarView {
  shared?: SharedAppView;
  source?: string;
  spoons?: boolean;
}

export function calendarUrl(day: CalendarDay | string, options?: CalendarView & {
  event?: string; series?: string; remove?: boolean; change?: string;
}) {
  const query = new URLSearchParams({ day: day.toString() });
  if (options?.event) query.set("event", options.event);
  if (options?.spoons) query.set("view", "spoons");
  if (options?.shared) return sharedAppUrl(options.shared.shareId, query);
  if (options?.series) query.set("series", options.series);
  if (options?.source) query.set("source", options.source);
  if (options?.remove) query.set("remove", "1");
  if (options?.change) query.set("change", options.change);
  return `${calendarPath}?${query}`;
}

function viewNavigation(day: CalendarDay, view: CalendarView) {
  return `<nav class="calendar-views" aria-label="Calendar views">
    <a href="${escape(calendarUrl(day, { ...view, spoons: false }))}"${view.spoons ? "" : ' aria-current="page"'}>Events</a>
    <a href="${escape(calendarUrl(day, { ...view, spoons: true }))}"${view.spoons ? ' aria-current="page"' : ""}>Spoons</a>
  </nav>`;
}

function backgroundField(value?: number) {
  return `<label class="calendar-all-day"><input type="checkbox" name="background" value="yes"${value ? " checked" : ""}>
    Background task · hide its month marker</label>`;
}

export function eventDays(month: CalendarDay, events: EventSummary[], timeZone: string) {
  events = events.filter(event => !event.background);
  const firstDay = dayNumber(month);
  const monthEnd = firstDay + month.daysInMonth;
  const days = new Set<number>();
  for (const event of events) {
    if (event.startDay === null) continue;
    for (let day = Math.max(event.startDay, firstDay); day < Math.min(event.endDay, monthEnd); day++) days.add(day);
  }
  const timed = events.filter((event) => event.startDay === null);
  if (timed.length && days.size < month.daysInMonth) {
    let start = startOfDay(month, timeZone);
    for (let day = firstDay; day < monthEnd; day++) {
      const end = startOfDay(fromDayNumber(day + 1), timeZone);
      if (start < end && timed.some((event) => event.startAt < end && event.endAt > start)) days.add(day);
      start = end;
    }
  }
  return days;
}

function monthPicker(
  day: CalendarDay, today: CalendarDay, view: CalendarView,
  days: { marked: ReadonlySet<number> } | { actuals: ReadonlyMap<number, number> },
) {
  const month = day.with({ day: 1 });
  const previous = parseCalendarDay(month.subtract({ months: 1 }).toString());
  const next = parseCalendarDay(month.add({ months: 1 }).toString());
  const firstDay = dayNumber(month);
  const selectedDay = dayNumber(day);
  const todayNumber = dayNumber(today);
  const cells = Array.from({ length: month.daysInMonth }, (_, index) => {
    const ordinal = firstDay + index;
    const date = dateForLabel(ordinal);
    const isoDay = date.toISOString().slice(0, 10);
    const selected = ordinal === selectedDay;
    const isToday = ordinal === todayNumber;
    const hasEvents = "marked" in days && days.marked.has(ordinal);
    const actual = "actuals" in days ? days.actuals.get(ordinal) : undefined;
    const remaining = actual === undefined ? null : dailySpoonBudget - actual;
    const balance = remaining === null ? null : balanceBands.find(({ minimum }) => remaining >= minimum);
    const dayLabel = `${fullDayFormat.format(date)}${isToday ? ", today" : ""}${hasEvents ? ", has events" : ""}`;
    const label = view.spoons
      ? `${dayLabel}, ${actual === undefined ? "no actual spoons recorded" : `${spoonQuantity(actual)} actual, ${remaining} left`}` : dayLabel;
    const classes = ["calendar-day-link", hasEvents && "has-events", isToday && "is-today",
      view.spoons && "calendar-spoon-day", balance && `spoon-balance-${balance.color}`].filter(Boolean).join(" ");
    return `<li><a href="${escape(calendarUrl(isoDay, view))}#agenda"
      class="${classes}"
      ${selected ? 'aria-current="date"' : ""} aria-label="${escape(label)}">
      <time datetime="${isoDay}">${index + 1}</time>
      ${actual === undefined ? "" : `<span class="calendar-spoon-net">${netSpoonFormat.format(actual)}</span>`}
    </a></li>`;
  }).join("");
  return `<section class="panel calendar-month" aria-labelledby="calendar-month">
    <header class="calendar-month-header">
      <h2 id="calendar-month">${monthFormat.format(dateForLabel(firstDay))}</h2>
      <nav class="calendar-month-nav" aria-label="Calendar navigation">
        ${previous ? `<a class="calendar-nav-button" href="${escape(calendarUrl(previous, view))}" aria-label="Previous month">‹</a>` : ""}
        <a class="calendar-nav-button" href="${escape(calendarUrl(today, view))}">Today</a>
        ${next ? `<a class="calendar-nav-button" href="${escape(calendarUrl(next, view))}" aria-label="Next month">›</a>` : ""}
      </nav>
    </header>
    <div class="calendar-day-grid calendar-weekdays" aria-hidden="true">${weekDays.map((name) => `<span>${name}</span>`).join("")}</div>
    <ul class="calendar-day-grid" aria-label="Choose a date">
      ${'<li aria-hidden="true"></li>'.repeat(month.dayOfWeek - 1)}${cells}
    </ul>
    ${view.spoons ? `<p class="calendar-zone calendar-spoon-caption">Each number below the date is the net actual spoons. Color shows the balance from ${dailySpoonBudget}.</p>
      <ul class="calendar-spoon-key" aria-label="Spoons left">
        ${balanceBands.map(({ color, label }) => `<li><span class="spoon-balance-${color}" aria-hidden="true"></span>${label}</li>`).join("")}
      </ul>` : ""}
  </section>`;
}

export function calendarOverview(
  { session, appearance }: ModuleRequest, day: CalendarDay, today: CalendarDay, timeZone: string,
  events: EventSummary[], notice: string,
  { shared, source = "", sources = [], canViewSpoons = false }: {
    shared?: SharedAppView; source?: string; sources?: CalendarSourceOption[]; canViewSpoons?: boolean;
  } = {},
) {
  const view = { shared, source };
  const month = day.with({ day: 1 });
  const window = calendarDayWindow(day, timeZone);
  const clock = agendaClock(timeZone);
  const agenda = eventsOnDay(events, window)
    .map((event) => `<li><a class="calendar-event" href="${escape(calendarUrl(day, { ...view, event: event.id }))}">
      <span class="calendar-event-time">${escape(agendaTime(event, window, clock))}</span>
      <strong>${escape(event.title)}</strong>
      ${event.location ? `<small>${escape(event.location)}</small>` : ""}
      ${event.googleCalendar ? `<small>Google Calendar · ${escape(event.googleCalendar)}</small>` : ""}
    </a></li>`).join("");
  return page("Calendar", `
    <div data-calendar-time-zone="${escape(timeZone)}">
      ${shared ? sharedViewHeading(shared) : ""}
      <header class="calendar-header">
        <h1>Calendar</h1>
        ${canViewSpoons ? viewNavigation(day, view) : ""}
        ${shared ? "" : `<div class="app-actions">
          <a class="secondary-link" href="${googleImportPath}?day=${day}">Import from Google</a>
          <a class="action" href="${escape(calendarUrl(day, { event: "new", source }))}">Add event</a>
        </div>`}
      </header>
      ${notice ? `<p class="saved-status" role="status">${escape(notice)}</p>` : ""}
      ${shared ? "" : `<div class="panel calendar-tools">
        <form class="calendar-source-filter" method="get" action="${calendarPath}">
          <input type="hidden" name="day" value="${day}">
          <div>
            <label for="calendar-source">Source calendar</label>
            <select id="calendar-source" name="source">
              ${sources.map((option) => `<option value="${escape(option.value)}"${option.value === source ? " selected" : ""}>${escape(option.label)}</option>`).join("")}
            </select>
          </div>
          <button type="submit" class="secondary">Filter</button>
        </form>
        <a class="secondary-link calendar-remove" href="${escape(clearCalendarUrl(day.toString(), source))}">Remove events</a>
      </div>`}
      <div class="calendar-layout">
        ${monthPicker(day, today, view, { marked: eventDays(month, events, timeZone) })}
        <section class="panel calendar-agenda" id="agenda" aria-labelledby="calendar-agenda-title">
          <h2 id="calendar-agenda-title"><time datetime="${day}">${dayFormat.format(dateForLabel(window.ordinal))}</time></h2>
          <p class="calendar-zone">${escape(timeZone)}</p>
          ${agenda ? `<ul class="calendar-event-list">${agenda}</ul>` : "<p>No events scheduled.</p>"}
        </section>
      </div>
    </div>
  `, { session, appearance, path: shared ? sharedAppViewPath : calendarPath });
}

export function calendarSpoonOverview(
  { session, appearance }: ModuleRequest, day: CalendarDay, today: CalendarDay, timeZone: string,
  actuals: ReadonlyMap<number, number>,
  { shared, source, reportShareId }: { shared?: SharedAppView; source: string; reportShareId: string | null },
) {
  const view = { shared, source, spoons: true };
  const ordinal = dayNumber(day);
  const actual = actuals.get(ordinal);
  const reportLink = reportShareId ? sharedAppUrl(reportShareId, new URLSearchParams({ day: day.toString() })) : reportUrl(day);
  return page("Calendar · Spoons", `
    <div data-calendar-time-zone="${escape(timeZone)}">
      ${shared ? sharedViewHeading(shared) : ""}
      <header class="calendar-header">
        <h1>Calendar</h1>
        ${viewNavigation(day, view)}
      </header>
      <div class="calendar-layout">
        ${monthPicker(day, today, view, { actuals })}
        <section class="panel calendar-agenda" id="agenda" aria-labelledby="calendar-agenda-title">
          <h2 id="calendar-agenda-title"><time datetime="${day}">${dayFormat.format(dateForLabel(ordinal))}</time></h2>
          ${actual === undefined ? "<p>No actual spoons recorded for this day.</p>" : `<dl class="report-totals">
            <div><dt>Actual spoons</dt><dd>${spoonQuantity(actual)}</dd></div>
            <div><dt>Spoons left</dt><dd>${dailySpoonBudget - actual}</dd></div>
          </dl>`}
          ${ordinal <= dayNumber(today) ? `<div class="app-actions"><a class="secondary-link" href="${escape(reportLink)}">Open Dagrapport</a></div>` : ""}
        </section>
      </div>
    </div>
  `, { session, appearance, path: shared ? sharedAppViewPath : calendarPath });
}

function eventDateRange(day: CalendarDay, event: CalendarEvent) {
  const fields = eventFields(day, event);
  return fields.allDay ? `${fields.startDate} – ${fields.endDate} · All day`
    : `${fields.startDate} ${fields.startTime} – ${fields.endDate} ${fields.endTime} · ${event.timeZone}`;
}

export function sharedCalendarEvent(
  { session, appearance }: ModuleRequest, day: CalendarDay, event: CalendarEvent, shared: SharedAppView,
) {
  return page(event.title, `
    ${sharedViewHeading(shared)}
    <a class="back-link" href="${escape(calendarUrl(day, { shared }))}">← Calendar</a>
    <section class="panel calendar-editor google-event-details">
      <h1>${escape(event.title)}</h1>
      <p>${escape(eventDateRange(day, event))}</p>
      ${event.location ? `<p>${escape(event.location)}</p>` : ""}
      ${event.googleCalendar ? `<p>Google Calendar · ${escape(event.googleCalendar)}</p>` : ""}
      ${event.googleCancelled ? '<p class="form-error">Cancelled in Google Calendar.</p>' : ""}
      ${event.googleDescription ? `<h2>Description</h2><p class="calendar-source-description">${escape(event.googleDescription)}</p>` : ""}
      ${event.notes ? `<h2>Calendar notes</h2><p class="calendar-source-description">${escape(event.notes)}</p>` : ""}
    </section>
  `, { session, appearance, path: sharedAppViewPath });
}

export function googleEventDetails(
  { session, appearance, request }: ModuleRequest, day: CalendarDay, event: CalendarEvent, notes = event.notes, error = "",
) {
  const when = eventDateRange(day, event);
  const source = sourceFilter(request);
  const back = escape(calendarUrl(day, { source }));
  return page(event.title, `
    <a class="back-link" href="${back}">← Calendar</a>
    <section class="panel calendar-editor google-event-details">
      <h1>${escape(event.title)}</h1>
      <p>Google Calendar · ${escape(event.googleCalendar ?? "")}</p>
      ${event.googleCancelled ? '<p class="form-error">Cancelled in Google Calendar.</p>' : ""}
      <p>${escape(when)}</p>
      ${event.location ? `<p>${escape(event.location)}</p>` : ""}
      ${event.googleDescription ? `<p class="calendar-source-description">${escape(event.googleDescription)}</p>` : ""}
      <form method="post" action="${back}">
        ${error ? `<p class="form-error" role="alert">${escape(error)}</p>` : ""}
        <input type="hidden" name="operation" value="update">
        <input type="hidden" name="id" value="${escape(event.id)}">
        <input type="hidden" name="revision" value="${event.revision}">
        ${backgroundField(event.background)}
        <label for="event-notes">Personal notes</label>
        <textarea id="event-notes" name="notes" rows="4" maxlength="${eventLimits.notes}">${escape(notes.slice(0, eventLimits.notes))}</textarea>
        <div class="app-actions">
          <button type="submit">Save changes</button>
          <a class="secondary-link" href="${back}">Back to Calendar</a>
          <a class="secondary-link calendar-remove" href="${escape(calendarUrl(day, { event: event.id, remove: true, source }))}">Remove event</a>
        </div>
      </form>
    </section>
  `, { session, appearance, path: calendarPath, status: error ? 400 : 200 });
}

export function recurringEventDetails(
  { session, appearance, request }: ModuleRequest, day: CalendarDay, event: CalendarEvent, series: string,
) {
  const source = sourceFilter(request);
  return page(event.title, `
    <a class="back-link" href="${escape(calendarUrl(day, { source }))}">← Calendar</a>
    <section class="panel calendar-editor">
      <h1>${escape(event.title)}</h1>
      <p>${escape(eventDateRange(day, event))}</p>
      ${event.location ? `<p>${escape(event.location)}</p>` : ""}
      ${event.notes ? `<p class="calendar-source-description">${escape(event.notes)}</p>` : ""}
      <form method="post" action="${escape(calendarUrl(day, { source }))}">
        <input type="hidden" name="operation" value="background">
        <input type="hidden" name="id" value="${escape(event.id)}">
        <input type="hidden" name="revision" value="${event.revision}">
        ${backgroundField(event.background)}
        <button type="submit">Save this occurrence</button>
      </form>
      <div class="app-actions">
        <a class="action" href="${escape(calendarUrl(day, { series, source }))}">Edit series</a>
        <a class="secondary-link calendar-remove" href="${escape(calendarUrl(day, { event: event.id, source, remove: true }))}">Remove this occurrence</a>
        <a class="secondary-link calendar-remove" href="${escape(calendarUrl(day, { series, source, remove: true }))}">Remove series</a>
      </div>
    </section>
  `, { session, appearance, path: calendarPath });
}

export function eventEditor(
  { session, appearance, request }: ModuleRequest, day: CalendarDay, deviceZone: string,
  id: string, fields: EventFields, event?: CalendarEvent, error = "",
  repeating?: { fields: RepeatFields; editSeries?: boolean },
) {
  const editSeries = repeating?.editSeries === true;
  const title = editSeries ? "Edit series" : event ? "Edit event" : "Add event";
  const operation = editSeries ? "update-series" : event ? "update" : "create";
  const timeZone = event?.timeZone ?? deviceZone;
  const source = sourceFilter(request);
  const back = escape(calendarUrl(day, { source }));
  const dateBounds = `min="${earliestDay}" max="${latestDay}"`;
  return page(title, `
    <div ${error ? "" : `data-calendar-time-zone="${escape(deviceZone)}"`}>
      <a class="back-link" href="${back}">← Calendar</a>
      <h1>${title}</h1>
      <form class="panel calendar-editor" method="post" action="${back}">
        ${error ? `<p class="form-error" role="alert">${escape(error)}</p>` : ""}
        <input type="hidden" name="operation" value="${operation}">
        <input type="hidden" name="id" value="${escape(id)}">
        <input type="hidden" name="time-zone" value="${escape(timeZone)}">
        ${event ? `<input type="hidden" name="revision" value="${event.revision}">` : ""}
        <label for="event-title">Title</label>
        <input id="event-title" name="title" type="text" maxlength="${eventLimits.title}" required
          value="${escape(fields.title.slice(0, eventLimits.title))}">
        <label class="calendar-all-day"><input type="checkbox" name="all-day" value="yes"${fields.allDay ? " checked" : ""}> All day</label>
        <p class="calendar-zone event-clock">Times in ${escape(timeZone)}</p>
        <div class="calendar-editor-dates">
          <div>
            <label for="event-start-date">Start date</label>
            <input id="event-start-date" name="start-date" type="date" ${dateBounds} required value="${escape(fields.startDate.slice(0, 10))}">
          </div>
          <div class="event-clock">
            <label for="event-start-time">Start time</label>
            <input id="event-start-time" name="start-time" type="time" value="${escape(fields.startTime.slice(0, 5))}">
          </div>
          <div>
            <label class="event-clock" for="event-end-date">End date</label>
            <label class="all-day-label" for="event-end-date">Last day</label>
            <input id="event-end-date" name="end-date" type="date" ${dateBounds} required value="${escape(fields.endDate.slice(0, 10))}">
          </div>
          <div class="event-clock">
            <label for="event-end-time">End time</label>
            <input id="event-end-time" name="end-time" type="time" value="${escape(fields.endTime.slice(0, 5))}">
          </div>
        </div>
        ${!event || editSeries ? repeatControls(repeating?.fields ?? noRepeat, editSeries) : ""}
        ${backgroundField(fields.background)}
        ${editSeries ? "<small>Individual background choices are preserved.</small>" : ""}
        <label for="event-location">Location</label>
        <input id="event-location" name="location" type="text" maxlength="${eventLimits.location}"
          value="${escape(fields.location.slice(0, eventLimits.location))}">
        <label for="event-notes">Notes</label>
        <textarea id="event-notes" name="notes" rows="4" maxlength="${eventLimits.notes}">${escape(fields.notes.slice(0, eventLimits.notes))}</textarea>
        <div class="app-actions">
          <button type="submit">${editSeries ? "Save series" : "Save event"}</button>
          <a class="secondary-link" href="${back}">Cancel</a>
          ${event ? `<a class="secondary-link calendar-remove" href="${escape(calendarUrl(day, {
            ...(editSeries ? { series: id } : { event: id }), remove: true, source,
          }))}">${editSeries ? "Remove series" : "Remove event"}</a>` : ""}
        </div>
      </form>
    </div>
  `, { session, appearance, path: calendarPath, status: error ? 400 : 200 });
}

export function confirmEventRemoval(
  { session, appearance, request }: ModuleRequest, day: CalendarDay, event: CalendarEvent, entireSeries = false,
) {
  const source = sourceFilter(request);
  const back = escape(calendarUrl(day, { source }));
  const title = entireSeries ? "Remove series" : event.repeat ? "Remove this occurrence" : "Remove event";
  const operation = entireSeries ? "remove-series" : event.repeat ? "remove-occurrence" : "remove";
  return page(title, `
    <a class="back-link" href="${back}">← Calendar</a>
    <h1>${title}</h1>
    <form class="panel calendar-editor" method="post" action="${back}">
      <p>${entireSeries ? "Remove every occurrence of" : "Remove"} <strong>${escape(event.title)}</strong> from your calendar?</p>
      ${entireSeries || event.repeat ? "<p>This also removes any linked Spoon Planner entries.</p>" : ""}
      <input type="hidden" name="operation" value="${operation}">
      <input type="hidden" name="id" value="${escape(event.id)}">
      <input type="hidden" name="revision" value="${event.revision}">
      <div class="app-actions">
        <button type="submit" class="calendar-remove-button">${title}</button>
        <a class="secondary-link" href="${escape(calendarUrl(day, { ...(entireSeries ? { series: event.id } : { event: event.id }), source }))}">Cancel</a>
      </div>
    </form>
  `, { session, appearance, path: calendarPath });
}

export function calendarProblem(
  { session, appearance, request }: ModuleRequest, day: CalendarDay, message: string, status: number, shared?: SharedAppView,
) {
  return page("Calendar", `
    <a class="back-link" href="${escape(calendarUrl(day, { shared, source: sourceFilter(request) }))}">← Calendar</a>
    <h1>Calendar</h1>
    <p class="panel" role="alert">${escape(message)}</p>
  `, { session, appearance, path: shared ? sharedAppViewPath : calendarPath, status });
}
