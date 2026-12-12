import { agendaClock, agendaTime, calendarDayWindow, type CalendarDayWindow } from "../calendar/agenda";
import { dateForLabel, dayNumber, type CalendarDay } from "../calendar/dates";
import type { EventSummary } from "../calendar/events";
import type { ModuleRequest } from "../modules";
import { escape, page } from "../pages";
import { moods, planNoteLength, spoonLabel, spoonMaximum, spoonMinimum, type SpoonPlan } from "./fields";

export const spoonPlannerKey = "spoon-planner";
const plannerPath = `/modules/${spoonPlannerKey}`;
const dateLabel = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" });

export interface PlannerDay {
  day: CalendarDay;
  window: CalendarDayWindow;
  events: EventSummary[];
}

export function plannerUrl(day?: CalendarDay, options?: { event?: string; before?: boolean; saved?: boolean }) {
  const query = new URLSearchParams();
  if (day) query.set(options?.before ? "before" : "day", day.toString());
  if (options?.event) query.set("event", options.event);
  if (options?.saved) query.set("saved", "1");
  return query.size ? `${plannerPath}?${query}` : plannerPath;
}

function plannerPage(context: ModuleRequest, zone: string, content: string, status = 200) {
  return page("Spoon Planner", `
    <div class="spoon-planner" data-calendar-time-zone="${escape(zone)}">${content}</div>
  `, { session: context.session, appearance: context.appearance, path: plannerPath, status });
}

function planSummary(plan: Pick<SpoonPlan, "mood" | "spoons"> | undefined) {
  if (!plan) return "";
  const mood = moods.find(({ value }) => plan.mood === value)?.label;
  return `<small class="spoon-plan-summary">${mood ? `${escape(mood)} · ` : ""}${spoonLabel(plan.spoons)}</small>`;
}

export function plannerAgenda(
  context: ModuleRequest, zone: string, days: PlannerDay[], plans: ReadonlyMap<string, Pick<SpoonPlan, "mood" | "spoons">>,
  options: { first: CalendarDay; today: CalendarDay; earlier: boolean; next: CalendarDay | null; saved: boolean },
) {
  const { first, today, earlier, next, saved } = options;
  const clock = agendaClock(zone);
  const sections = days.map(({ day, window, events }) => {
    const isToday = day.equals(today);
    return `<section class="panel spoon-day" aria-labelledby="spoon-day-${day}">
      <h2 id="spoon-day-${day}">${isToday ? "Today · " : ""}<time datetime="${day}">${dateLabel.format(dateForLabel(window.ordinal))}</time></h2>
      ${events.length ? `<ul class="calendar-event-list">
        ${events.map((event) => `<li><a class="calendar-event" href="${escape(plannerUrl(day, { event: event.id }))}">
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
        ${earlier ? `<a class="secondary-link" href="${escape(plannerUrl(first, { before: true }))}">Earlier appointments</a>` : ""}
        ${!first.equals(today) ? `<a class="secondary-link" href="${plannerUrl()}">Today</a>` : ""}
      </nav>` : ""}
    </header>
    ${saved ? '<p class="saved-status" role="status">Plan saved.</p>' : ""}
    <div data-spoon-days>${sections || (next ? "" : '<p class="panel">No appointments in this range.</p>')}</div>
    <p class="spoon-more" data-spoon-pagination>
      ${next ? `<a class="secondary-link" href="${escape(plannerUrl(next))}" data-spoon-more>More appointments</a>` : ""}
    </p>
    <p class="spoon-load-status" role="status" data-spoon-load-status></p>
  `);
}

export function spoonPlanEditor(
  context: ModuleRequest, zone: string, day: CalendarDay, event: EventSummary, plan: SpoonPlan,
  error?: { message: string; status: number },
) {
  const date = dateLabel.format(dateForLabel(dayNumber(day)));
  const time = agendaTime(event, calendarDayWindow(day, zone), agendaClock(zone));
  const back = escape(plannerUrl(day));
  return plannerPage(context, zone, `
    <a class="back-link" href="${back}">← Spoon Planner</a>
    <h1 class="spoon-appointment-title">${escape(event.title)}</h1>
    <p><time datetime="${day}">${date}</time> · ${escape(time)}${event.location ? ` · ${escape(event.location)}` : ""}</p>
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
        <span>−12 Recovery</span><span>0</span><span>+12 Expenditure</span>
      </div>
      <label for="spoon-note">Mood or energy note <small>(optional)</small></label>
      <textarea id="spoon-note" name="note" rows="3" maxlength="${planNoteLength}">${escape(plan.note)}</textarea>
      <div class="app-actions">
        <button type="submit">Save plan</button>
        <a class="secondary-link" href="${back}">Cancel</a>
      </div>
    </form>
  `, error?.status);
}

export function plannerProblem(context: ModuleRequest, zone: string, day: CalendarDay, message: string, status: number) {
  return plannerPage(context, zone, `
    <a class="back-link" href="${escape(plannerUrl(day))}">← Spoon Planner</a>
    <h1>Spoon Planner</h1>
    <p class="panel" role="alert">${escape(message)}</p>
  `, status);
}
