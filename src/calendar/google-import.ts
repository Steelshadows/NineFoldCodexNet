import type { ModuleRequest } from "../modules";
import { redirect } from "../pages";
import { calendarTimeZone, parseCalendarDay, parseTimeZone, todayIn, type CalendarDay } from "./dates";
import {
  consentUrl, exchangeGoogleCode, googleConfig, GoogleImportError, importWindow, listGoogleCalendars, listGoogleEvents,
  oauthDigest, oauthValue, openGoogleCredential, sealGoogleCredential, type GoogleConfig,
} from "./google-api";
import { googleConsent, googleImportUrl, googlePicker, googleProblem, googleProgress, googleStart, type GoogleSelectionFields } from "./google-pages";
import {
  claimGoogleCallback, commitGoogleEventPage, createGoogleImport, getGoogleImport, saveGoogleCalendarPage,
  saveGoogleConnection, saveGoogleSelection, stopGoogleImport, type GoogleImportRun, type GoogleImportStore,
} from "./google-store";
import { googleCallbackPath } from "./paths";

interface GoogleFlow {
  context: ModuleRequest;
  store: GoogleImportStore;
  config: GoogleConfig;
  day: CalendarDay;
  zone: string;
}

const notices = new Map([
  ["expired", "The Google connection expired. Connect again to start another import."],
  ["stopped", "Google was disconnected. Events already imported are in your calendar."],
  ["denied", "Google Calendar access was cancelled."],
  ["scopes", "Allow both requested Google Calendar permissions when you connect."],
  ["connection-error", "Google Calendar could not connect. Try again."],
]);
const retry = "Google Calendar could not complete this request. Try again to continue.";

function credentialContext(store: GoogleImportStore, id: string, type: "verifier" | "access") {
  return `ninefold:google-calendar:${store.owner}:${store.sessionHash}:${id}:${type}`;
}

async function begin({ context, store, config, day }: GoogleFlow) {
  const id = crypto.randomUUID();
  const state = oauthValue();
  const verifier = oauthValue();
  const [stateHash, sealed, url] = await Promise.all([
    oauthDigest(state),
    sealGoogleCredential(config, verifier, credentialContext(store, id, "verifier")),
    consentUrl(config, state, verifier),
  ]);
  await createGoogleImport(store, { id, stateHash, verifier: sealed, viewDay: day.toString() });
  return googleConsent(context, day, url);
}

async function callback(flow: GoogleFlow, run: GoogleImportRun | null, query: URLSearchParams) {
  const { context, store, config, day } = flow;
  const state = query.get("state");
  if (!run || run.stage !== "authorizing" || !state || !/^[a-z0-9_-]{43}$/i.test(state)
    || !await claimGoogleCallback(store, run, await oauthDigest(state))) {
    return googleProblem(context, day, "This Google connection link has expired or has already been used.", 400);
  }
  const code = query.get("code");
  if (query.has("error") || !code || code.length > 8192) {
    await stopGoogleImport(store, run.id, run.step);
    return redirect(googleImportUrl(day, { notice: "denied" }));
  }
  try {
    const verifier = await openGoogleCredential(config, run.verifier, credentialContext(store, run.id, "verifier"));
    const { token, expiresAt } = await exchangeGoogleCode(config, code, verifier);
    const [accessToken, { calendars, next }] = await Promise.all([
      sealGoogleCredential(config, token, credentialContext(store, run.id, "access")),
      listGoogleCalendars(token, null),
    ]);
    const saved = await saveGoogleConnection(store, run, { accessToken, expiresAt, calendars, next });
    if (!saved) return googleProblem(context, day, "This Google connection is no longer available.", 409);
    return redirect(googleImportUrl(day));
  } catch (error) {
    await stopGoogleImport(store, run.id, run.step);
    if (!(error instanceof GoogleImportError)) throw error;
    return redirect(googleImportUrl(day, { notice: error.kind === "scopes" ? "scopes" : "connection-error" }));
  }
}

function selectionFields(day: CalendarDay, zone: string, run: GoogleImportRun, form?: FormData): GoogleSelectionFields {
  if (form) {
    const first = form.get("first-day");
    const last = form.get("last-day");
    return {
      firstDay: typeof first === "string" ? first : "", lastDay: typeof last === "string" ? last : "",
      timeZone: parseTimeZone(form.get("time-zone")) ?? zone,
      selected: new Set(form.getAll("calendar").filter((id) => typeof id === "string")),
    };
  }
  const first = day.with({ day: 1 });
  const defaultCalendar = run.calendars.find((calendar) => calendar.primary) ?? run.calendars[0];
  return {
    firstDay: first.toString(), lastDay: first.with({ day: first.daysInMonth }).toString(),
    timeZone: zone, selected: new Set(defaultCalendar ? [defaultCalendar.id] : []),
  };
}

async function selectCalendars(flow: GoogleFlow, run: GoogleImportRun, form: FormData) {
  const { context, store, config, day, zone } = flow;
  const fields = selectionFields(day, zone, run, form);
  if (form.get("action") === "more") {
    if (!run.listPage) return redirect(googleImportUrl(day));
    try {
      const token = await openGoogleCredential(config, run.accessToken, credentialContext(store, run.id, "access"));
      const page = await listGoogleCalendars(token, run.listPage);
      const calendars = [...new Map([...run.calendars, ...page.calendars].map((calendar) => [calendar.id, calendar])).values()];
      const updated = await saveGoogleCalendarPage(store, run, calendars, page.next);
      return updated ? googlePicker(context, day, updated, fields) : redirect(googleImportUrl(day));
    } catch (error) {
      if (!(error instanceof GoogleImportError)) throw error;
      if (error.kind !== "expired") return googlePicker(context, day, run, fields, retry, 502);
      await stopGoogleImport(store, run.id, run.step);
      return redirect(googleImportUrl(day, { notice: "expired" }));
    }
  }

  const calendars = run.calendars.filter((calendar) => fields.selected.has(calendar.id));
  if (!calendars.length || calendars.length !== fields.selected.size) {
    return googlePicker(context, day, run, fields, "Choose at least one of the listed Google calendars.", 400);
  }
  const first = parseCalendarDay(fields.firstDay);
  const last = parseCalendarDay(fields.lastDay);
  if (!first || !last || fields.firstDay > fields.lastDay) {
    return googlePicker(context, day, run, fields, "Choose a valid first and last day for the import.", 400);
  }
  const saved = await saveGoogleSelection(store, run, {
    calendars, firstDay: first.toString(), lastDay: last.toString(), timeZone: fields.timeZone,
  });
  return redirect(googleImportUrl(day, { advance: saved }));
}

async function advanceImport(flow: GoogleFlow, run: GoogleImportRun) {
  const { context, store, config, day } = flow;
  const first = parseCalendarDay(run.firstDay);
  const last = parseCalendarDay(run.lastDay);
  const calendar = run.calendars[run.calendarIndex];
  if (!first || !last || !calendar || !run.timeZone) {
    return googleProblem(context, day, "This import could not be resumed. Stop it and start another import.", 409);
  }
  try {
    const token = await openGoogleCredential(config, run.accessToken, credentialContext(store, run.id, "access"));
    const batch = await listGoogleEvents(token, calendar, importWindow(first, last, run.timeZone), run.eventsPage);
    const committed = await commitGoogleEventPage(store, run, calendar, batch);
    return redirect(googleImportUrl(day, { advance: committed }));
  } catch (error) {
    if (!(error instanceof GoogleImportError)) throw error;
    if (error.kind !== "expired") return googleProgress(context, day, run, false, retry, 502);
    await stopGoogleImport(store, run.id, run.step);
    return redirect(googleImportUrl(day, { notice: "expired" }));
  }
}

export async function handleGoogleImport(context: ModuleRequest, url: URL) {
  const { request, env, origin, session } = context;
  const zone = calendarTimeZone(request);
  const requestedDay = parseCalendarDay(url.searchParams.get("day")) ?? todayIn(zone);
  const config = googleConfig(env, origin);
  if (!config) return googleStart(context, requestedDay, false);

  const store = { db: env.DB, owner: session.userId, sessionHash: session.sessionHash };
  const run = await getGoogleImport(store);
  const day = parseCalendarDay(run?.viewDay) ?? requestedDay;
  const flow = { context, store, config, day, zone };
  if (url.pathname === googleCallbackPath) return callback(flow, run, url.searchParams);

  if (request.method === "GET") {
    if (run?.stage === "selecting") return googlePicker(context, day, run, selectionFields(day, zone, run));
    if (run?.stage === "running" || run?.stage === "complete") {
      return googleProgress(context, day, run, run.stage === "running" && url.searchParams.get("advance") === "1");
    }
    return googleStart(context, day, true, notices.get(url.searchParams.get("notice") ?? "") ?? "", run ?? undefined);
  }

  const form = await request.formData();
  const action = form.get("action");
  if (action === "connect") {
    if (run && (run.stage === "running" || run.stage === "selecting" || run.stage === "exchanging")) {
      return redirect(googleImportUrl(day));
    }
    return begin(flow);
  }
  if (!run) return redirect(googleImportUrl(day, { notice: "expired" }));
  if (form.get("id") !== run.id) return redirect(googleImportUrl(day));
  if (action === "stop") {
    await stopGoogleImport(store, run.id);
    return redirect(googleImportUrl(day, { notice: "stopped" }));
  }
  if (form.get("step") !== run.step) return redirect(googleImportUrl(day));
  if (run.stage === "selecting" && (action === "import" || action === "more")) return selectCalendars(flow, run, form);
  if (run.stage === "running" && action === "advance") return advanceImport(flow, run);
  return googleProblem(context, day, "Choose an action for this import.", 400);
}
