import type { ModuleRequest } from "../modules";
import { escape, page } from "../pages";
import { earliestDay, latestDay, type CalendarDay } from "./dates";
import type { GoogleImportRun } from "./google-store";
import { calendarUrl } from "./pages";
import { googleImportPath } from "./paths";

export function googleImportUrl(day: CalendarDay, options?: { advance?: boolean; notice?: string }) {
  const query = new URLSearchParams({ day: day.toString() });
  if (options?.advance) query.set("advance", "1");
  if (options?.notice) query.set("notice", options.notice);
  return `${googleImportPath}?${query}`;
}

function googlePage(context: ModuleRequest, day: CalendarDay, content: string, status = 200) {
  return page("Import from Google", `
    <a class="back-link" href="${escape(calendarUrl(day))}">← Calendar</a>
    <h1>Import from Google</h1>
    ${content}
  `, { session: context.session, appearance: context.appearance, path: googleImportPath, status });
}

function runFields(run: GoogleImportRun) {
  return `<input type="hidden" name="id" value="${escape(run.id)}">
    <input type="hidden" name="step" value="${escape(run.step)}">`;
}

function stopForm(day: CalendarDay, run: GoogleImportRun, label: string) {
  return `<form method="post" action="${escape(googleImportUrl(day))}" data-google-import-stop>
    ${runFields(run)}
    <button class="secondary" type="submit" name="action" value="stop">${label}</button>
  </form>`;
}

export function googleStart(
  context: ModuleRequest, day: CalendarDay, configured: boolean, notice = "", run?: GoogleImportRun,
) {
  return googlePage(context, day, `<section class="panel google-import-panel">
    ${notice ? `<p role="status">${escape(notice)}</p>` : ""}
    ${configured ? `
      <p>Connect Google Calendar to copy events into your private NineFold calendar.</p>
      <p>NineFold requests read-only access for this import.</p>
      <div class="app-actions">
        <form method="post" action="${escape(googleImportUrl(day))}">
          <button type="submit" name="action" value="connect">Connect Google Calendar</button>
        </form>
        ${run ? stopForm(day, run, "Cancel connection") : ""}
      </div>` : "<p>Google Calendar import needs to be configured by a NineFold administrator.</p>"}
  </section>`);
}

export function googleConsent(context: ModuleRequest, day: CalendarDay, url: string) {
  return googlePage(context, day, `<section class="panel google-import-panel">
    <h2>Connect your Google account</h2>
    <p>Google will ask for permission to list your calendars and read events. You’ll choose what to import when you return.</p>
    <a class="action" href="${escape(url)}" rel="noreferrer">Continue to Google</a>
  </section>`);
}

export interface GoogleSelectionFields {
  firstDay: string;
  lastDay: string;
  timeZone: string;
  selected: ReadonlySet<string>;
}

export function googlePicker(
  context: ModuleRequest, day: CalendarDay, run: GoogleImportRun, fields: GoogleSelectionFields,
  error = "", status = 200,
) {
  return googlePage(context, day, `<section class="panel google-import-panel">
    <h2>Choose what to import</h2>
    ${error ? `<p class="form-error" role="alert">${escape(error)}</p>` : ""}
    <form method="post" action="${escape(googleImportUrl(day))}">
      ${runFields(run)}
      <input type="hidden" name="time-zone" value="${escape(fields.timeZone)}">
      <fieldset class="notification-accounts">
        <legend>Google calendars</legend>
        ${run.calendars.length ? `<div class="recipient-list">
          ${run.calendars.map((calendar) => `<label class="recipient-option">
            <input name="calendar" type="checkbox" value="${escape(calendar.id)}"${fields.selected.has(calendar.id) ? " checked" : ""}>
            <span><strong>${escape(calendar.name)}</strong><small>${escape(calendar.timeZone)}</small></span>
          </label>`).join("")}
        </div>` : "<p>No readable calendars were found.</p>"}
      </fieldset>
      ${run.listPage ? '<button class="secondary" type="submit" name="action" value="more" formnovalidate>Load more calendars</button>' : ""}
      <p class="calendar-zone">Dates in ${escape(fields.timeZone)}</p>
      <div class="calendar-editor-dates">
        <div>
          <label for="import-first-day">First day</label>
          <input id="import-first-day" name="first-day" type="date" min="${earliestDay}" max="${latestDay}" required
            value="${escape(fields.firstDay.slice(0, 10))}">
        </div>
        <div>
          <label for="import-last-day">Last day</label>
          <input id="import-last-day" name="last-day" type="date" min="${earliestDay}" max="${latestDay}" required
            value="${escape(fields.lastDay.slice(0, 10))}">
        </div>
      </div>
      <button type="submit" name="action" value="import"${run.calendars.length ? "" : " disabled"}>Import events</button>
    </form>
    ${stopForm(day, run, "Disconnect Google")}
  </section>`, status);
}

export function googleProgress(
  context: ModuleRequest, day: CalendarDay, run: GoogleImportRun, advance: boolean, error = "", status = 200,
) {
  const done = run.stage === "complete";
  const calendar = run.calendars[run.calendarIndex];
  return googlePage(context, day, `<section class="panel google-import-panel">
    <h2>${done ? "Import complete" : "Import in progress"}</h2>
    ${error ? `<p class="form-error" role="alert">${escape(error)}</p>` : ""}
    ${calendar ? `<p role="status">Calendar ${run.calendarIndex + 1} of ${run.calendars.length} · ${escape(calendar.name)}</p>` : ""}
    <dl class="google-import-counts">
      <div><dt>Imported</dt><dd>${run.added}</dd></div>
      <div><dt>Updated</dt><dd>${run.updated}</dd></div>
      <div><dt>Skipped</dt><dd>${run.skipped}</dd></div>
      <div><dt>Cancelled</dt><dd>${run.cancelled}</dd></div>
    </dl>
    ${done ? `<div class="app-actions">
      <a class="action" href="${escape(calendarUrl(run.firstDay ?? day))}">Back to Calendar</a>
      <form method="post" action="${escape(googleImportUrl(day))}">
        <button class="secondary" type="submit" name="action" value="connect">Start another import</button>
      </form>
    </div>` : `
      <div class="app-actions">
        <form method="post" action="${escape(googleImportUrl(day))}"${advance ? " data-google-import-advance" : ""}>
          ${runFields(run)}
          <input type="hidden" name="action" value="advance">
          <button type="submit">Continue import</button>
        </form>
        ${stopForm(day, run, "Stop import")}
      </div>`}
  </section>`, status);
}

export function googleProblem(context: ModuleRequest, day: CalendarDay, error: string, status: number) {
  return googlePage(context, day, `<section class="panel google-import-panel">
    <p class="form-error" role="alert">${escape(error)}</p>
    <a class="action" href="${escape(googleImportUrl(day))}">Open Google import</a>
  </section>`, status);
}
