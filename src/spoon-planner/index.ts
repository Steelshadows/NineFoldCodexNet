import { accountAppGrants } from "../app-access";
import { calendarDayWindow, eventOccursOnDay, eventsOnDay } from "../calendar/agenda";
import {
  calendarTimeZone, dayNumber, earliestDay, fromDayNumber, localDateTime, parseCalendarDay, todayIn, type CalendarDay,
} from "../calendar/dates";
import { adjacentEventDay, getCalendarEvent, listCalendarEvents } from "../calendar/events";
import { listCalendarSeries } from "../calendar/series-store";
import { reportKey, reportUrl } from "../dagrapport/paths";
import type { ModuleRequest } from "../modules";
import { redirect } from "../pages";
import type { SharedAppView } from "../sharing/paths";
import { emptyPlan, parseSpoonPlan } from "./fields";
import { plannerAgenda, plannerProblem, plannerUrl, sharedSpoonPlan, spoonPlanEditor, type PlannerDay } from "./pages";
import { getSpoonPlan, listSpoonPlans, saveSpoonPlan } from "./plans";

const daysPerPage = 7;

async function openAppointment(context: ModuleRequest, zone: string, day: CalendarDay, id: string, shared?: SharedAppView) {
  const { env: { DB: db }, request, session } = context;
  const ownerId = shared?.ownerId ?? session.userId;
  const event = await getCalendarEvent(db, ownerId, id);
  if (!event || event.googleCancelled) return plannerProblem(context, zone, day, "Appointment not found.", 404, shared);
  if (!eventOccursOnDay(event, calendarDayWindow(day, zone))) {
    const start = event.startDay !== null ? fromDayNumber(event.startDay)
      : localDateTime(event.startAt, zone).toPlainDate();
    day = parseCalendarDay(start.toString()) ?? day;
  }

  if (shared || request.method === "GET") {
    const plan = await getSpoonPlan(db, ownerId, event.id);
    if (shared) return sharedSpoonPlan(context, zone, day, event, plan, shared);
    const canReport = day.toString() <= todayIn(zone).toString() && (await accountAppGrants(db, session.userId)).has(reportKey);
    const forceEnabled = event.repeat && await db.prepare("SELECT force_proliferate FROM users WHERE id = ?")
      .bind(ownerId).first<number>("force_proliferate");
    return spoonPlanEditor(context, zone, day, event, plan ?? emptyPlan, {
      forceEnabled: !!forceEnabled,
      reportLink: canReport ? reportUrl(day, { add: true, event: event.id, fromPlanner: true }) : undefined,
    });
  }
  const form = await request.formData();
  if (event.repeat && form.get("action") === "force-setting") {
    await db.prepare(`
      UPDATE users SET force_proliferate = ? WHERE id = ? AND active = 1
        AND EXISTS (SELECT 1 FROM sessions WHERE user_id = users.id AND token_hash = ? AND expires_at > unixepoch())
    `).bind(Number(form.get("enable") === "yes"), ownerId, session.sessionHash).run();
    return redirect(plannerUrl(day, { event: event.id }));
  }
  const plan = parseSpoonPlan(form);
  if (!plan) {
    const saved = await getSpoonPlan(db, session.userId, event.id);
    return spoonPlanEditor(context, zone, day, event, saved ?? emptyPlan, {
      error: { message: "Use a listed mood, a whole spoon value from −12 to +12, and a note of 400 characters or fewer.", status: 400 },
    });
  }
  const scope = form.get("scope") ?? "one";
  const force = form.get("action") === "force";
  if ((scope !== "one" && scope !== "future" && scope !== "all") || (force && scope === "one")) {
    return plannerProblem(context, zone, day, "Select a series range before using Force proliferate.", 400);
  }
  if ((event.repeat && form.get("series-revision") !== String(event.revision))
    || !await saveSpoonPlan(db, session, event, plan, scope, force)) {
    return spoonPlanEditor(context, zone, day, event, plan, {
      error: { message: "The appointment or plan changed. Go back and open the appointment again before saving.", status: 409 },
    });
  }
  return redirect(plannerUrl(day, { saved: true }));
}

export async function handleSpoonPlanner(context: ModuleRequest, shared?: SharedAppView) {
  const { request, env: { DB: db }, session: { userId } } = context;
  if (shared && request.method !== "GET") return new Response("Method not allowed", { status: 405 });
  const ownerId = shared?.ownerId ?? userId;
  const query = new URL(request.url).searchParams;
  const zone = calendarTimeZone(request);
  const today = todayIn(zone);
  const day = parseCalendarDay(query.get("day")) ?? today;
  const id = query.get("event");
  if (id !== null) return openAppointment(context, zone, day, id, shared);
  if (request.method === "POST") return plannerProblem(context, zone, day, "Choose an appointment to plan.", 400);

  const series = await listCalendarSeries(db, ownerId);
  const before = parseCalendarDay(query.get("before"));
  const last = before ? await adjacentEventDay(db, ownerId, before, zone, "before", series) : null;
  const first = last ? parseCalendarDay(last.subtract({ days: daysPerPage - 1 }).toString())
    ?? parseCalendarDay(earliestDay)! : day;
  const end = last ? last.add({ days: 1 }) : first.add({ days: daysPerPage });
  const [events, earlier, next] = await Promise.all([
    listCalendarEvents(db, ownerId, first, end, zone, { series }),
    adjacentEventDay(db, ownerId, first, zone, "before", series),
    adjacentEventDay(db, ownerId, end, zone, "from", series),
  ]);
  const days: PlannerDay[] = [];
  const lastOrdinal = dayNumber(end);
  for (let ordinal = dayNumber(first); ordinal < lastOrdinal; ordinal++) {
    const date = fromDayNumber(ordinal);
    if (!events.length && !date.equals(today)) continue;
    const window = calendarDayWindow(date, zone);
    const appointments = eventsOnDay(events, window);
    if (appointments.length || date.equals(today)) days.push({ day: date, window, events: appointments });
  }
  const plans = await listSpoonPlans(db, ownerId, events.map((event) => event.id));
  return plannerAgenda(context, zone, days, plans, {
    first, today, earlier: earlier !== null, next, saved: !shared && query.get("saved") === "1", shared,
  });
}

export function readSharedSpoonPlanner(context: ModuleRequest, shared: SharedAppView) {
  return handleSpoonPlanner(context, shared);
}
