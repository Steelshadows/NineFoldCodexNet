import { accountAppGrants } from "../app-access";
import { calendarDayWindow, eventOccursOnDay, eventsOnDay } from "../calendar/agenda";
import { calendarTimeZone, dayNumber, fromDayNumber, todayIn } from "../calendar/dates";
import { getCalendarEvent, listCalendarEvents } from "../calendar/events";
import { calendarKey } from "../calendar/paths";
import { isUuid } from "../ids";
import type { ModuleRequest } from "../modules";
import { redirect } from "../pages";
import type { SharedAppView } from "../sharing/paths";
import { spoonPlannerKey } from "../spoon-planner/pages";
import { getSpoonPlan, listSpoonPlans } from "../spoon-planner/plans";
import { exportReports } from "./export";
import {
  appointmentTiming, dayOnOrBefore, readReportFields, reportFields, retroactiveEvent, validateReport,
  type ReportEntry, type ReportFields,
} from "./fields";
import { removeReportPage, reportDayPage, reportEditor, reportProblem, type ReportView } from "./pages";
import { reportExportPath, reportUrl } from "./paths";
import { deleteReport, getReport, listReports, reportForAppointment, saveReport, type ReportLink } from "./store";

const changed = { message: "This entry or appointment changed. Review it and try again.", status: 409 };
const unavailable = { message: "Report entry unavailable.", status: 404 };

function canLink(view: ReportView) {
  return view.calendar || view.planner;
}

async function appointmentsForDay(context: ModuleRequest, view: ReportView) {
  if (!canLink(view)) return [];
  const { day, zone } = view;
  const events = await listCalendarEvents(context.env.DB, context.session.userId, day, day.add({ days: 1 }), zone);
  return eventsOnDay(events, calendarDayWindow(day, zone));
}

async function chooseLink(
  context: ModuleRequest, view: ReportView, fields: ReportFields, entry?: ReportEntry,
): Promise<{ link: ReportLink } | { error: string }> {
  if (!fields.appointment || fields.appointment === "keep") {
    return { link: { kind: "stored", id: fields.appointment === "keep" ? entry?.eventId ?? null : null } };
  }
  if (fields.appointment === "new") {
    if (!view.calendar) return { error: "Calendar access is required to add an appointment." };
    const result = retroactiveEvent(fields, view.day, view.today, view.zone, Date.now());
    return "error" in result ? result : { link: { kind: "new", id: crypto.randomUUID(), event: result.event } };
  }
  if (canLink(view)) {
    const event = await getCalendarEvent(context.env.DB, context.session.userId, fields.appointment);
    if (event && !event.googleCancelled && eventOccursOnDay(event, calendarDayWindow(view.day, view.zone))) {
      return { link: { kind: "appointment", event } };
    }
  }
  return { error: "Choose an available appointment for this report date." };
}

async function saveEntry(context: ModuleRequest, view: ReportView, form: FormData, entry?: ReportEntry) {
  const { env: { DB: db }, session } = context;
  const action = form.get("action");
  if (entry && action === "remove") {
    if (form.get("revision") === String(entry.revision) && await deleteReport(db, session, entry)) {
      return redirect(reportUrl(view.day, { result: "removed" }));
    }
    const current = await getReport(db, session.userId, entry.id);
    return current ? removeReportPage(context, view, current, changed) : reportProblem(context, view, unavailable);
  }

  const id = entry?.id ?? form.get("id");
  if (action !== "save" || !isUuid(id)) return reportProblem(context, view, { message: "Choose a report activity.", status: 400 });
  const fields = readReportFields(form);
  const problem = async (issue: typeof changed, current = entry) =>
    reportEditor(context, view, id, fields, await appointmentsForDay(context, view), current, issue);
  if (entry && form.get("revision") !== String(entry.revision)) return problem(changed);

  const selected = await chooseLink(context, view, fields, entry);
  if ("error" in selected) return problem({ message: selected.error, status: 400 });
  if (!fields.title && selected.link.kind === "appointment") fields.title = selected.link.event.title;
  const validated = validateReport(fields, selected.link.kind === "new" ? null : entry?.timing);
  if ("error" in validated) return problem({ message: validated.error, status: 400 });
  if (await saveReport(db, session, id, dayNumber(view.day), validated.report, selected.link, entry?.revision ?? null)) {
    return redirect(reportUrl(view.day, { result: selected.link.kind === "new" ? "scheduled" : "saved" }));
  }
  const current = await getReport(db, session.userId, id);
  if (!entry && current) return redirect(reportUrl(fromDayNumber(current.day), { entry: current.id }));
  return entry && !current ? reportProblem(context, view, unavailable) : problem(changed, current ?? undefined);
}

export async function handleDagrapport(context: ModuleRequest, shared?: SharedAppView) {
  const { request, env: { DB: db }, session } = context;
  const { pathname, searchParams: query } = new URL(request.url);
  const zone = calendarTimeZone(request);
  const today = todayIn(zone);
  const selected = dayOnOrBefore(query.get("day"), today);
  if (shared) {
    if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });
    const day = selected ?? today;
    const entries = await listReports(db, shared.ownerId, dayNumber(day));
    return reportDayPage(context, { day, today, zone, calendar: false, planner: false, shared }, entries, [], new Map());
  }
  if (pathname === reportExportPath) return exportReports(context, selected ?? today, today, query);

  const id = query.get("entry");
  const [grants, entry] = await Promise.all([
    accountAppGrants(db, session.userId),
    isUuid(id) ? getReport(db, session.userId, id) : null,
  ]);
  const view = {
    day: entry ? fromDayNumber(entry.day) : selected ?? today, today, zone,
    calendar: grants.has(calendarKey), planner: grants.has(spoonPlannerKey),
  };
  if (id !== null && !entry) return reportProblem(context, view, unavailable);
  if (request.method === "POST") {
    if (!entry && !selected) {
      return reportProblem(context, view, { message: "Choose today or an earlier report date.", status: 400 });
    }
    return saveEntry(context, view, await request.formData(), entry ?? undefined);
  }

  if (entry || query.get("add") === "1") {
    if (entry && query.get("remove") === "1") return removeReportPage(context, view, entry);
    const appointments = await appointmentsForDay(context, view);
    const event = query.get("event");
    const prefill = !entry && event ? appointments.find((item) => item.id === event) : undefined;
    if (!entry && event && !prefill) {
      return reportProblem(context, view, { message: "Appointment unavailable for this report date.", status: 404 });
    }
    if (prefill) {
      const previous = await reportForAppointment(db, session.userId, dayNumber(view.day), prefill.id);
      if (previous) return redirect(reportUrl(view.day, { entry: previous }));
      if (view.planner && query.get("from") === "planner") {
        const fields = reportFields(undefined, prefill, appointmentTiming(prefill, view.day, zone));
        const plan = await getSpoonPlan(db, session.userId, prefill.id);
        if (plan) {
          fields.mood = plan.mood ?? "";
          fields.spoons = String(plan.spoons);
          fields.note = plan.note;
        }
        return reportEditor(context, view, crypto.randomUUID(), fields, appointments);
      }
    }
    const originalTiming = entry?.timing === null
      ? appointmentTiming(appointments.find((event) => event.id === entry.eventId), view.day, zone) : null;
    return reportEditor(context, view, entry?.id ?? crypto.randomUUID(), reportFields(entry ?? undefined, prefill, originalTiming),
      appointments, entry ?? undefined);
  }

  const entries = await listReports(db, session.userId, dayNumber(view.day));
  const linked = entries.flatMap((item) => item.eventId ? [item.eventId] : []);
  const [appointments, plans] = await Promise.all([
    linked.length ? appointmentsForDay(context, view) : [],
    view.planner ? listSpoonPlans(db, session.userId, linked) : new Map(),
  ]);
  return reportDayPage(context, view, entries, appointments, plans);
}
