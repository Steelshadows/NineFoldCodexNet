import { isUuid } from "../ids";
import type { ModuleRequest } from "../modules";
import { escape, page, redirect } from "../pages";
import {
  calendarImportIsActive, commitCalendarClear, getCalendarClear, prepareCalendarClear,
  type ClearCriteria, type ClearSelection,
} from "./clear-store";
import { earliestDay, latestDay, parseCalendarDay, type CalendarDay } from "./dates";
import { calendarUrl } from "./pages";
import { calendarPath, clearCalendarUrl, googleImportPath, withoutSpoonValue } from "./paths";
import { listCalendarSources, sourceFilter, type CalendarSourceOption } from "./sources";

// Workers that predate the Type filter reject this confirmation format.
const protectedConfirmationPrefix = "exclude-planned-";

function chooseEvents(
  context: ModuleRequest, day: CalendarDay, timeZone: string, sources: CalendarSourceOption[], fields: ClearSelection,
  error?: { message: string; status: number },
) {
  const { session, appearance, request } = context;
  const source = sourceFilter(request);
  const dateBounds = `min="${earliestDay}" max="${latestDay}"`;
  return page("Remove events", `
    <a class="back-link" href="${escape(calendarUrl(day, { source }))}">← Calendar</a>
    <h1>Remove events</h1>
    <form class="panel calendar-editor" method="post" action="${escape(clearCalendarUrl(day.toString(), source, fields.excludePlanned))}">
      ${error ? `<p class="form-error" role="alert">${escape(error.message)}</p>` : ""}
      <label for="clear-source">Source calendar</label>
      <select id="clear-source" name="source">
        ${sources.map((option) => `<option value="${escape(option.value)}"${option.value === fields.source ? " selected" : ""}>${escape(option.label)}</option>`).join("")}
      </select>
      <label for="clear-type">Type</label>
      <select id="clear-type" name="type">
        <option value="all"${fields.excludePlanned ? "" : " selected"}>All appointments</option>
        <option value="${withoutSpoonValue}"${fields.excludePlanned ? " selected" : ""}>Exclude appointments with a spoon value</option>
      </select>
      <p>Leave both dates blank to apply your filters across all dates. Dates are inclusive and match events that overlap the range in ${escape(timeZone)}.</p>
      <div class="calendar-editor-dates">
        <div>
          <label for="clear-first">First date</label>
          <input id="clear-first" name="first-day" type="date" ${dateBounds} value="${escape(fields.firstDay)}">
        </div>
        <div>
          <label for="clear-last">Last date</label>
          <input id="clear-last" name="last-day" type="date" ${dateBounds} value="${escape(fields.lastDay)}">
        </div>
      </div>
      <button type="submit" name="action" value="review-by-type">Review removal</button>
    </form>
  `, { session, appearance, path: calendarPath, status: error?.status });
}

function confirmClear(context: ModuleRequest, day: CalendarDay, criteria: ClearCriteria, id: string) {
  const source = sourceFilter(context.request);
  const formUrl = escape(clearCalendarUrl(day.toString(), criteria.source, criteria.excludePlanned));
  const emptying = criteria.calendar.kind === "all" && !criteria.firstDay && !criteria.lastDay && !criteria.excludePlanned;
  const span = criteria.firstDay && criteria.lastDay ? `${criteria.firstDay} through ${criteria.lastDay}`
    : criteria.firstDay ? `From ${criteria.firstDay}` : criteria.lastDay ? `Through ${criteria.lastDay}` : "All dates";
  const title = emptying ? "Empty your calendar?" : "Remove matching events?";
  return page(title, `
    <a class="back-link" href="${escape(calendarUrl(day, { source }))}">← Calendar</a>
    <h1>${title}</h1>
    <form class="panel calendar-editor" method="post" action="${formUrl}">
      <dl class="calendar-clear-selection">
        <dt>Source</dt><dd>${escape(criteria.label)}</dd>
        <dt>Type</dt><dd>${criteria.excludePlanned ? "Appointments without a saved spoon value" : "All appointments"}</dd>
        <dt>Dates</dt><dd>${escape(span)}</dd>
      </dl>
      ${criteria.firstDay || criteria.lastDay ? `<p class="calendar-zone">${escape(criteria.timeZone)}</p>` : ""}
      <p>${criteria.excludePlanned
        ? "A saved spoon value, including zero, protects each appointment or occurrence."
        : "This removes the matching events and their linked Spoon Planner entries."}
        ${criteria.firstDay || criteria.lastDay ? "Matching events that overlap the selected dates are removed in full." : ""}</p>
      ${criteria.calendar.kind !== "native" ? "<p>Google keeps its originals. Importing again can restore local copies.</p>" : ""}
      <input type="hidden" name="confirmation" value="${escape(id)}">
      <div class="app-actions">
        <button type="submit" class="calendar-remove-button" name="action" value="remove">${emptying ? "Empty calendar" : "Remove matching events"}</button>
        <a class="secondary-link" href="${formUrl}">Cancel</a>
      </div>
    </form>
  `, { session: context.session, appearance: context.appearance, path: calendarPath });
}

export async function handleCalendarClear(context: ModuleRequest, day: CalendarDay, timeZone: string) {
  const { request, env: { DB: db }, session } = context;
  const sources = await listCalendarSources(db, session.userId);
  const selected = sources.find((option) => option.value === sourceFilter(request))?.value ?? "";
  const defaults = {
    source: selected, firstDay: "", lastDay: "",
    excludePlanned: new URL(request.url).searchParams.get("type") === withoutSpoonValue,
  };
  if (request.method === "GET") return chooseEvents(context, day, timeZone, sources, defaults);

  const form = await request.formData();
  const action = form.get("action");
  if (action === "review-by-type" || action === "review") {
    const selection = sources.find((option) => option.value === form.get("source"));
    const start = form.get("first-day");
    const end = form.get("last-day");
    const first = parseCalendarDay(start);
    const last = parseCalendarDay(end);
    const type = form.get("type");
    const validType = type === "all" || type === withoutSpoonValue || (type === null && action === "review");
    const fields = {
      source: selection?.value ?? selected, firstDay: first?.toString() ?? "", lastDay: last?.toString() ?? "",
      excludePlanned: type === withoutSpoonValue,
    };
    if (!selection || !validType || (start !== "" && !first) || (end !== "" && !last)
      || (first && last && fields.firstDay > fields.lastDay)) {
      return chooseEvents(context, day, timeZone, sources, fields, {
        message: "Choose an available calendar, an appointment type, and valid dates in order.", status: 400,
      });
    }
    if (selection.source.kind !== "native" && await calendarImportIsActive(db, session.userId)) {
      return page("Google import in progress", `
        <h1>Google import in progress</h1>
        <p>Finish or stop the current Google import before removing Google events.</p>
        <div class="app-actions">
          <a class="action" href="${googleImportPath}?day=${day}">Open Google import</a>
          <a class="secondary-link" href="${escape(clearCalendarUrl(day.toString(), fields.source, fields.excludePlanned))}">Back to removal</a>
        </div>
      `, { session, appearance: context.appearance, path: calendarPath, status: 409 });
    }
    const id = (fields.excludePlanned ? protectedConfirmationPrefix : "") + crypto.randomUUID();
    const criteria = { ...fields, calendar: selection.source, label: selection.label, timeZone };
    await prepareCalendarClear(db, session, id, criteria);
    return confirmClear(context, day, criteria, id);
  }

  const retry = { message: "Review the removal again. The confirmation expired or the calendar changed.", status: 409 };
  const id = form.get("confirmation");
  const validConfirmation = typeof id === "string"
    && isUuid(id.startsWith(protectedConfirmationPrefix) ? id.slice(protectedConfirmationPrefix.length) : id);
  if (action === "remove" && validConfirmation) {
    const criteria = await getCalendarClear(db, session, id);
    if (criteria) {
      const result = await commitCalendarClear(db, session, id, criteria);
      if (result !== "changed") return redirect(calendarUrl(day, { source: criteria.source, change: result }));
      return chooseEvents(context, day, timeZone, sources, criteria, retry);
    }
  }
  return chooseEvents(context, day, timeZone, sources, defaults, retry);
}
