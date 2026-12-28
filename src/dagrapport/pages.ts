import { agendaClock, agendaTime, calendarDayWindow } from "../calendar/agenda";
import { dateForLabel, dayNumber, earliestDay, fromDayNumber, parseCalendarDay, type CalendarDay } from "../calendar/dates";
import { eventLimits, type EventSummary } from "../calendar/events";
import { calendarUrl } from "../calendar/pages";
import type { ModuleRequest } from "../modules";
import { escape, page } from "../pages";
import { sharedViewHeading } from "../sharing/pages";
import { sharedAppViewPath, type SharedAppView } from "../sharing/paths";
import { parseSpoonValue, spoonLabel, spoonMaximum, spoonMinimum, spoonQuantity, type SpoonPlan } from "../spoon-planner/fields";
import { plannerUrl } from "../spoon-planner/pages";
import {
  actualMoods, appointmentTiming, reportNoteLimit, reportOrderTime, type ReportEntry, type ReportFields, type ReportTiming,
} from "./fields";
import { reportExportPath, reportPath, reportUrl } from "./paths";

export interface ReportView {
  day: CalendarDay;
  today: CalendarDay;
  zone: string;
  calendar: boolean;
  planner: boolean;
  shared?: SharedAppView;
}

export interface ReportIssue {
  message: string;
  status: number;
}

const dateLabel = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", dateStyle: "full" });
const shortDate = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
const notices = new Map([
  ["saved", "Report entry saved."],
  ["scheduled", "Report entry and Calendar appointment saved."],
  ["removed", "Report entry removed."],
]);

function frame(context: ModuleRequest, view: ReportView, title: string, contents: string, issue?: ReportIssue) {
  const { shared } = view;
  const notice = shared ? undefined : notices.get(new URL(context.request.url).searchParams.get("result") ?? "");
  const feedback = issue ? `<p class="form-error" role="alert">${escape(issue.message)}</p>`
    : notice ? `<p class="saved-status" role="status">${escape(notice)}</p>` : "";
  return page(title, `
    <div class="daily-report"${issue ? "" : ` data-calendar-time-zone="${escape(view.zone)}"`}>
      ${shared ? sharedViewHeading(shared) : ""}${feedback}${contents}
    </div>`, { session: context.session, appearance: context.appearance, path: shared ? sharedAppViewPath : reportPath, status: issue?.status });
}

function reportDate(day: CalendarDay) {
  return `<time datetime="${day}">${escape(dateLabel.format(dateForLabel(dayNumber(day))))}</time>`;
}

function reportTimes(day: CalendarDay, timing: ReportTiming | null, useAppointment: boolean) {
  if (!timing?.startTime && !timing?.endTime) return "";
  const { startTime, endTime, endDay } = timing;
  const start = startTime ? `<time datetime="${day}T${escape(startTime)}">${escape(startTime)}</time>` : "";
  const endDate = endDay === null ? day : fromDayNumber(endDay);
  const end = endTime ? `<time datetime="${endDate}T${escape(endTime)}">${escape(endTime)}</time>${endDay === null
    ? "" : ` on ${escape(shortDate.format(dateForLabel(endDay)))}`}` : "";
  const times = start && end ? `${start}–${end}` : start ? `Starts at ${start}` : `Ends at ${end}`;
  return `<p class="report-time">${useAppointment ? "<strong>Appointment time</strong> " : ""}${times}</p>`;
}

export function reportDayPage(
  context: ModuleRequest, view: ReportView, entries: ReportEntry[], appointments: EventSummary[],
  plans: ReadonlyMap<string, Pick<SpoonPlan, "spoons">>,
) {
  const { day, today, shared } = view;
  const previous = parseCalendarDay(day.subtract({ days: 1 }).toString());
  const next = day.toString() < today.toString() ? day.add({ days: 1 }) : null;
  const byId = new Map(appointments.map((event) => [event.id, event]));
  const measured = entries.flatMap((entry) => entry.spoons === null ? [] : [entry.spoons]);
  const expenditure = measured.reduce((total, spoons) => total + Math.max(0, spoons), 0);
  const recovery = measured.reduce((total, spoons) => total + Math.min(0, spoons), 0);
  const ordinal = dayNumber(day);
  // The store returns newest first. Stable sorting keeps that order for equal times.
  const ordered = entries.map((entry) => {
    const appointment = entry.eventId ? byId.get(entry.eventId) : undefined;
    const timing = entry.timing ?? appointmentTiming(appointment, day, view.zone);
    return { entry, appointment, timing, order: reportOrderTime(timing, ordinal) };
  }).sort((a, b) => a.order - b.order);
  const rows = ordered.map(({ entry, appointment, timing }) => {
    const estimate = appointment ? plans.get(appointment.id) : undefined;
    const mood = actualMoods.find(({ value }) => value === entry.mood)?.label;
    const actual = entry.spoons === null ? mood : [spoonLabel(entry.spoons), mood].filter(Boolean).join(" · ");
    const link = appointment && (view.calendar
      ? calendarUrl(day, { event: appointment.id }) : plannerUrl(day, { event: appointment.id }));
    return `<li class="panel report-card">
      <header class="report-heading">
        <h3>${escape(entry.title)}</h3>
        ${shared ? "" : `<a class="secondary-link" href="${escape(reportUrl(day, { entry: entry.id }))}" aria-label="Edit ${escape(entry.title)}">Edit</a>`}
      </header>
      ${reportTimes(day, timing, entry.timing === null)}
      ${actual ? `<p><strong>Actual</strong> ${escape(actual)}</p>` : ""}
      ${estimate ? `<p><strong>Planned</strong> ${spoonLabel(estimate.spoons)}</p>` : ""}
      ${entry.note ? `<p class="calendar-source-description">${escape(entry.note)}</p>` : ""}
      ${link && appointment ? `<a href="${escape(link)}">Appointment · ${escape(appointment.title)}</a>`
        : !shared && entry.eventId ? '<small class="calendar-zone">Linked appointment unavailable for this day.</small>' : ""}
    </li>`;
  }).join("");
  return frame(context, view, "Dagrapport", `
    <header class="report-heading">
      <h1>Dagrapport</h1>
      ${shared ? "" : `<div class="app-actions">
        <a class="secondary-link" href="${reportExportPath}?day=${day}">Export reports</a>
        <a class="action" href="${escape(reportUrl(day, { add: true }))}">Log activity</a>
      </div>`}
    </header>
    <section class="panel">
      <h2>${reportDate(day)}</h2>
      <nav class="app-actions report-day-nav" aria-label="Report dates">
        ${previous ? `<a class="secondary-link" href="${escape(reportUrl(previous, { shared }))}">Previous day</a>` : ""}
        ${next ? `<a class="secondary-link" href="${escape(reportUrl(next, { shared }))}">Next day</a>
          <a class="secondary-link" href="${escape(reportUrl(today, { shared }))}">Today</a>` : ""}
      </nav>
      <form class="report-date-form" method="get" action="${shared ? sharedAppViewPath : reportPath}">
        ${shared ? `<input type="hidden" name="share" value="${escape(shared.shareId)}">` : ""}
        <div>
          <label for="report-day">Report date</label>
          <input id="report-day" type="date" name="day" min="${earliestDay}" max="${today}" value="${day}" required>
        </div>
        <button type="submit" class="secondary">Go to date</button>
      </form>
      ${measured.length ? `<dl class="report-totals" aria-label="Actual spoons for this day">
        <div><dt>Expended</dt><dd>${spoonQuantity(expenditure)}</dd></div>
        <div><dt>Recovered</dt><dd>${spoonQuantity(Math.abs(recovery))}</dd></div>
      </dl>` : ""}
    </section>
    ${rows ? `<ul class="report-entries" aria-label="Logged activities">${rows}</ul>` : "<p>No activities logged for this day.</p>"}`);
}

export function reportEditor(
  context: ModuleRequest, view: ReportView, id: string, fields: ReportFields, appointments: EventSummary[],
  entry?: ReportEntry, issue?: ReportIssue,
) {
  const { day, zone } = view;
  const action = reportUrl(day, entry ? { entry: id } : { add: true });
  const retainLink = entry?.eventId && !appointments.some((event) => event.id === entry.eventId);
  const selected = retainLink && fields.appointment === entry.eventId ? "keep" : fields.appointment;
  const window = calendarDayWindow(day, zone);
  const clock = appointments.length ? agendaClock(zone) : null;
  const heading = entry ? "Edit activity" : "Log activity";
  const spoons = parseSpoonValue(fields.spoons);
  const options = appointments.map((event) => `<option value="${escape(event.id)}"${selected === event.id ? " selected" : ""}>
    ${escape(event.title)} · ${escape(agendaTime(event, window, clock!))}
  </option>`).join("");
  return frame(context, view, heading, `
    <a class="back-link" href="${escape(reportUrl(day))}">← Dagrapport</a>
    <h1>${heading}</h1>
    <p>${reportDate(day)}</p>
    <form class="panel report-form" method="post" action="${escape(action)}">
      ${entry ? `<input type="hidden" name="revision" value="${entry.revision}">` : `<input type="hidden" name="id" value="${escape(id)}">`}
      <label for="report-title">Activity</label>
      <input id="report-title" name="title" type="text" maxlength="${eventLimits.title}"
        value="${escape(fields.title.slice(0, eventLimits.title))}"${appointments.length ? ' placeholder="Defaults to the selected appointment title"' : " required"}>
      ${view.calendar || view.planner || retainLink ? `
        <label for="report-appointment">Calendar appointment <small>(optional)</small></label>
        <select id="report-appointment" name="appointment">
          <option value="">No appointment</option>
          ${retainLink ? `<option value="keep"${selected === "keep" ? " selected" : ""}>Keep original appointment link</option>` : ""}
          ${options}
          ${view.calendar ? `<option value="new"${selected === "new" ? " selected" : ""}>Create a past Calendar appointment</option>` : ""}
        </select>` : ""}
        <fieldset class="report-timing-fields">
          <legend>Activity timing</legend>
          <div class="calendar-editor-dates">
            <div>
              <label for="report-start-time">Start time <small>(optional)</small></label>
              <input id="report-start-time" type="time" name="start-time" value="${escape(fields.startTime.slice(0, 5))}">
            </div>
            <div>
              <label for="report-end-time">End time <small>(optional)</small></label>
              <input id="report-end-time" type="time" name="end-time" value="${escape(fields.endTime.slice(0, 5))}">
            </div>
          </div>
          ${view.calendar ? `<p class="report-calendar-timing">For a timed Calendar appointment, enter both times in ${escape(zone)}. Leave both blank for all day.</p>` : ""}
        </fieldset>
      <label for="report-mood">Actual mood <small>(optional)</small></label>
      <select id="report-mood" name="mood">
        <option value="">Not set</option>
        ${actualMoods.map(({ value, label }) => `<option value="${value}"${fields.mood === value ? " selected" : ""}>${escape(label)}</option>`).join("")}
      </select>
      <div class="spoon-range-heading">
        <label for="report-spoons">Actual spoons <small>(optional)</small></label>
        <output for="report-spoons" id="spoon-value-label">${spoonLabel(spoons ?? 0)}</output>
      </div>
      <input id="report-spoons" type="range" name="spoon-slider" min="${spoonMinimum}" max="${spoonMaximum}" step="1"
        value="${spoons ?? 0}" aria-describedby="report-scale" data-spoon-slider>
      <div class="spoon-scale" id="report-scale"><span>12 recovered</span><span>0</span><span>12 expended</span></div>
      <label class="report-spoon-choice">
        <input type="checkbox" name="record-spoons" value="yes" data-record-spoons${spoons === null ? "" : " checked"}>
        Record spoon value
      </label>
      <label for="report-note">What happened? <small>(optional)</small></label>
      <textarea id="report-note" name="note" rows="4" maxlength="${reportNoteLimit}">${escape(fields.note.slice(0, reportNoteLimit))}</textarea>
      <div class="app-actions">
        <button type="submit" name="action" value="save">Save activity</button>
        <a class="secondary-link" href="${escape(reportUrl(day))}">Cancel</a>
        ${entry ? `<a class="secondary-link calendar-remove" href="${escape(action)}&amp;remove=1">Remove entry</a>` : ""}
      </div>
    </form>`, issue);
}

export function removeReportPage(context: ModuleRequest, view: ReportView, entry: ReportEntry, issue?: ReportIssue) {
  const url = escape(reportUrl(view.day, { entry: entry.id }));
  return frame(context, view, "Remove report entry", `
    <a class="back-link" href="${url}">← Activity</a>
    <h1>Remove entry</h1>
    <form class="panel" method="post" action="${url}&amp;remove=1">
      <p>Remove <strong>${escape(entry.title)}</strong> from Dagrapport?</p>
      <input type="hidden" name="revision" value="${entry.revision}">
      <div class="app-actions">
        <button type="submit" name="action" value="remove" class="calendar-remove-button">Remove entry</button>
        <a class="secondary-link" href="${url}">Cancel</a>
      </div>
    </form>`, issue);
}

export function reportProblem(context: ModuleRequest, view: ReportView, issue: ReportIssue) {
  return frame(context, view, "Dagrapport", `<a class="back-link" href="${escape(reportUrl(view.day))}">← Dagrapport</a>
    <h1>Dagrapport</h1>`, issue);
}
