import { agendaClock, agendaTime, calendarDayWindow, type CalendarDayWindow } from "../calendar/agenda";
import { dateForLabel, dayNumber, type CalendarDay } from "../calendar/dates";
import type { CalendarEvent, EventSummary } from "../calendar/events";
import type { ModuleRequest } from "../modules";
import { escape, page } from "../pages";
import { sharedViewHeading } from "../sharing/pages";
import { sharedAppUrl, sharedAppViewPath, type SharedAppView } from "../sharing/paths";
import { moods, planNoteLength, spoonLabel, spoonMaximum, spoonMinimum, type SpoonPlan } from "./fields";

export const spoonPlannerKey = "spoon-planner";
const plannerPath = `/modules/${spoonPlannerKey}`;
const dateLabel = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" });

export interface PlannerDay {
  day: CalendarDay;
  window: CalendarDayWindow;
  events: EventSummary[];
}

export function plannerUrl(day?: CalendarDay, options?: {
  event?: string; before?: boolean; saved?: boolean; shared?: SharedAppView;
}) {
  const query = new URLSearchParams();
  if (day) query.set(options?.before ? "before" : "day", day.toString());
  if (options?.event) query.set("event", options.event);
  if (options?.shared) return sharedAppUrl(options.shared.shareId, query);
  if (options?.saved) query.set("saved", "1");
  return query.size ? `${plannerPath}?${query}` : plannerPath;
}

function plannerPage(context: ModuleRequest, zone: string, content: string, status = 200, shared?: SharedAppView) {
  return page("Spoon Planner", `
    <div class="spoon-planner" data-calendar-time-zone="${escape(zone)}">
      ${shared ? sharedViewHeading(shared) : ""}${content}
    </div>
  `, { session: context.session, appearance: context.appearance, path: shared ? sharedAppViewPath : plannerPath, status });
}

function moodName(mood: SpoonPlan["mood"]) {
  return moods.find(({ value }) => mood === value)?.label;
}

function planSummary(plan: Pick<SpoonPlan, "mood" | "spoons"> | undefined) {
  if (!plan) return "";
  const mood = moodName(plan.mood);
  return `<small class="spoon-plan-summary">${mood ? `${escape(mood)} · ` : ""}${spoonLabel(plan.spoons)}</small>`;
}

export function plannerAgenda(
  context: ModuleRequest, zone: string, days: PlannerDay[], plans: ReadonlyMap<string, Pick<SpoonPlan, "mood" | "spoons">>,
  options: { first: CalendarDay; today: CalendarDay; earlier: boolean; next: CalendarDay | null; saved: boolean; shared?: SharedAppView },
) {
  const { first, today, earlier, next, saved, shared } = options;
  const clock = agendaClock(zone);
  const sections = days.map(({ day, window, events }) => {
    const isToday = day.equals(today);
    return `<section class="panel spoon-day" aria-labelledby="spoon-day-${day}">
      <h2 id="spoon-day-${day}">${isToday ? "Today · " : ""}<time datetime="${day}">${dateLabel.format(dateForLabel(window.ordinal))}</time></h2>
      ${events.length ? `<ul class="calendar-event-list">
        ${events.map((event) => `<li><a class="calendar-event" href="${escape(plannerUrl(day, { event: event.id, shared }))}">
          <span class="calendar-event-time">${escape(agendaTime(event, window, clock))}</span>
          <strong>${escape(event.title)}</strong>
          ${event.location ? `<small>${escape(event.location)}</small>` : ""}
          ${planSummary(plans.get(event.id))}
        </a></li>`).join("")}
      </ul>` : `<p>${isToday ? "No appointments today." : "No appointments this day."}</p>`}
    </section>`;
  }).join("");
  return plannerPage(context, zone, `
    <header class="spoon-planner-header">
      <h1>Spoon Planner</h1>
      ${earlier || !first.equals(today) ? `<nav class="app-actions" aria-label="Appointment dates">
        ${earlier ? `<a class="secondary-link" href="${escape(plannerUrl(first, { before: true, shared }))}">Earlier appointments</a>` : ""}
        ${!first.equals(today) ? `<a class="secondary-link" href="${escape(plannerUrl(undefined, { shared }))}">Today</a>` : ""}
      </nav>` : ""}
    </header>
    ${saved ? '<p class="saved-status" role="status">Plan saved.</p>' : ""}
    <div data-spoon-days>${sections || (next ? "" : '<p class="panel">No appointments in this range.</p>')}</div>
    <p class="spoon-more" data-spoon-pagination>
      ${next ? `<a class="secondary-link" href="${escape(plannerUrl(next, { shared }))}" data-spoon-more>More appointments</a>` : ""}
    </p>
    <p class="spoon-load-status" role="status" data-spoon-load-status></p>
  `, 200, shared);
}

function appointmentHeading(zone: string, day: CalendarDay, event: EventSummary) {
  const date = dateLabel.format(dateForLabel(dayNumber(day)));
  const time = agendaTime(event, calendarDayWindow(day, zone), agendaClock(zone));
  return `<h1 class="spoon-appointment-title">${escape(event.title)}</h1>
    <p><time datetime="${day}">${date}</time> · ${escape(time)}${event.location ? ` · ${escape(event.location)}` : ""}</p>`;
}

export function sharedSpoonPlan(
  context: ModuleRequest, zone: string, day: CalendarDay, event: EventSummary, plan: SpoonPlan | null, shared: SharedAppView,
) {
  return plannerPage(context, zone, `
    <a class="back-link" href="${escape(plannerUrl(day, { shared }))}">← Spoon Planner</a>
    ${appointmentHeading(zone, day, event)}
    <section class="panel">
      <h2>Spoon plan</h2>
      ${plan ? `<dl class="shared-plan">
        <div><dt>Anticipatory mood</dt><dd>${escape(moodName(plan.mood) ?? "Not set")}</dd></div>
        <div><dt>Spoons</dt><dd>${spoonLabel(plan.spoons)}</dd></div>
        ${plan.note ? `<div><dt>Mood or energy note</dt><dd class="calendar-source-description">${escape(plan.note)}</dd></div>` : ""}
      </dl>` : "<p>No plan saved for this appointment.</p>"}
    </section>
  `, 200, shared);
}

export function spoonPlanEditor(
  context: ModuleRequest, zone: string, day: CalendarDay, event: CalendarEvent, plan: SpoonPlan,
  { error, reportLink, forceEnabled }: { forceEnabled?: boolean; error?: { message: string; status: number }; reportLink?: string } = {},
) {
  const back = escape(plannerUrl(day));
  return plannerPage(context, zone, `
    <a class="back-link" href="${back}">← Spoon Planner</a>
    ${appointmentHeading(zone, day, event)}
    ${reportLink ? `<div class="app-actions spoon-report-link"><a class="action" href="${escape(reportLink)}">Log in Dagrapport</a></div>` : ""}
    <form class="panel spoon-plan-form" method="post" action="${escape(plannerUrl(day, { event: event.id }))}">
      ${error ? `<p class="form-error" role="alert">${escape(error.message)}</p>` : ""}
      <input type="hidden" name="revision" value="${plan.revision}">
      <label for="spoon-mood">Anticipatory mood</label>
      <select id="spoon-mood" name="mood">
        <option value="">Not set</option>
        ${moods.map(({ value, label }) => `<option value="${value}"${plan.mood === value ? " selected" : ""}>${escape(label)}</option>`).join("")}
      </select>
      <div class="spoon-range-heading">
        <label for="spoon-value">Spoons</label>
        <output for="spoon-value" id="spoon-value-label">${spoonLabel(plan.spoons)}</output>
      </div>
      <input name="spoons" id="spoon-value" type="range" min="${spoonMinimum}" max="${spoonMaximum}" step="1"
        value="${plan.spoons}" aria-describedby="spoon-scale" data-spoon-slider>
      <div class="spoon-scale" id="spoon-scale">
        <span>12 recovered</span><span>0</span><span>12 expended</span>
      </div>
      <label for="spoon-note">Mood or energy note <small>(optional)</small></label>
      <textarea id="spoon-note" name="note" rows="3" maxlength="${planNoteLength}">${escape(plan.note)}</textarea>
      ${event.repeat ? `
        <input type="hidden" name="series-revision" value="${event.revision}">
        <label for="scope">Apply plan to</label>
        <select id="scope" name="scope">
          <option value="one">This occurrence only</option>
          <option value="future">This and future occurrences</option>
          <option value="all">Entire series</option>
        </select>
        <p>Save updates this appointment and fills only unplanned occurrences in the selected range. Existing presets and individual plans are preserved.</p>
      ` : ""}
      <div class="app-actions">
        <button type="submit">Save plan</button>
        <a class="secondary-link" href="${back}">Cancel</a>
      </div>
      ${event.repeat && forceEnabled ? `
        <details>
          <summary>Overwrite existing plans</summary>
          <p>Choose a series range above. This replaces all moods, spoons and notes in that range, including individual edits.</p>
          <button type="submit" name="action" value="force">Force proliferate</button>
        </details>` : ""}
    </form>
    ${event.repeat ? `<details class="panel">
      <summary>Series settings</summary>
      <form method="post" action="${escape(plannerUrl(day, { event: event.id }))}">
        <input type="hidden" name="action" value="force-setting">
        <label class="calendar-all-day"><input name="enable" type="checkbox" value="yes"${forceEnabled ? " checked" : ""}>
          Show Force proliferate for all my repeating appointments</label>
        <p>Changing this account setting reloads the appointment. Save any plan edits first.</p>
        <button type="submit">Save setting</button>
      </form>
    </details>` : ""}
  `, error?.status);
}

export function plannerProblem(
  context: ModuleRequest, zone: string, day: CalendarDay, message: string, status: number, shared?: SharedAppView,
) {
  return plannerPage(context, zone, `
    <a class="back-link" href="${escape(plannerUrl(day, { shared }))}">← Spoon Planner</a>
    <h1>Spoon Planner</h1>
    <p class="panel" role="alert">${escape(message)}</p>
  `, status, shared);
}
