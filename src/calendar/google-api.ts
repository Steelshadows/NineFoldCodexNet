import { Temporal } from "@js-temporal/polyfill";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import type { Env } from "../auth";
import { dayNumber, parseCalendarDay, parseTimeZone, startOfDay, type CalendarDay } from "./dates";
import { eventLimits, type EventRange } from "./events";
import { googleCallbackPath } from "./paths";

const scopes = [
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/calendar.events.readonly",
];
const encoder = new TextEncoder();
const api = "https://www.googleapis.com/calendar/v3";
const authEndpoint = "https://accounts.google.com/o/oauth2/v2/auth";
const tokenEndpoint = "https://oauth2.googleapis.com/token";

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  key: string;
  callback: string;
}

export class GoogleImportError extends Error {
  constructor(readonly kind: "expired" | "scopes" | "unavailable") {
    super(kind);
  }
}

export interface GoogleCalendar {
  id: string;
  name: string;
  timeZone: string;
  primary: boolean;
}

export interface GoogleCancellation {
  providerId: string;
  updatedAt: number | null;
}

export type GoogleEvent = EventRange & {
  providerId: string;
  updatedAt: number;
  title: string;
  location: string;
  description: string;
  recurringId: string | null;
  originalStart: string | null;
};

interface DateWindow {
  first: CalendarDay;
  end: CalendarDay;
  firstDay: number;
  endDay: number;
  startAt: number;
  endAt: number;
}

export function googleConfig(env: Env, origin: URL): GoogleConfig | null {
  const clientId = env.GOOGLE_CALENDAR_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CALENDAR_CLIENT_SECRET?.trim();
  const key = env.GOOGLE_CALENDAR_TOKEN_KEY?.trim();
  if (!clientId || !clientSecret || !key || !/^[0-9a-f]{64}$/i.test(key)) return null;
  return { clientId, clientSecret, key, callback: new URL(googleCallbackPath, origin).href };
}

export function oauthValue() {
  return isoBase64URL.fromBuffer(crypto.getRandomValues(new Uint8Array(32)));
}

export async function oauthDigest(value: string) {
  return isoBase64URL.fromBuffer(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
}

async function encryptionKey(config: GoogleConfig) {
  const bytes = Uint8Array.from(config.key.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16));
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function sealGoogleCredential(config: GoogleConfig, value: string, context: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({
    name: "AES-GCM", iv, additionalData: encoder.encode(context),
  }, await encryptionKey(config), encoder.encode(value));
  return `${isoBase64URL.fromBuffer(iv)}.${isoBase64URL.fromBuffer(new Uint8Array(sealed))}`;
}

export async function openGoogleCredential(config: GoogleConfig, value: string | null, context: string) {
  try {
    const [iv, sealed] = (value ?? "").split(".");
    const plain = await crypto.subtle.decrypt({
      name: "AES-GCM", iv: isoBase64URL.toBuffer(iv), additionalData: encoder.encode(context),
    }, await encryptionKey(config), isoBase64URL.toBuffer(sealed));
    return new TextDecoder().decode(plain);
  } catch {
    throw new GoogleImportError("expired");
  }
}

export async function consentUrl(config: GoogleConfig, state: string, verifier: string) {
  const url = new URL(authEndpoint);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.callback,
    response_type: "code",
    access_type: "online",
    scope: scopes.join(" "),
    state,
    code_challenge_method: "S256",
    code_challenge: await oauthDigest(verifier),
  }).toString();
  return url.href;
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

async function googleJson(url: string | URL, init: RequestInit = {}) {
  let response: Response;
  try {
    response = await fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(12_000) });
  } catch {
    throw new GoogleImportError("unavailable");
  }
  if (response.status === 401) throw new GoogleImportError("expired");
  if (!response.ok) throw new GoogleImportError("unavailable");
  const body: unknown = await response.json().catch(() => null);
  const data = record(body);
  if (!data) throw new GoogleImportError("unavailable");
  return data;
}

export async function exchangeGoogleCode(config: GoogleConfig, code: string, verifier: string) {
  const data = await googleJson(tokenEndpoint, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code", client_id: config.clientId, client_secret: config.clientSecret,
      redirect_uri: config.callback, code, code_verifier: verifier,
    }),
  });
  const { access_token: token, expires_in: duration, scope, token_type: type } = data;
  if (typeof scope === "string" && !scopes.every((required) => scope.split(/\s+/).includes(required))) {
    throw new GoogleImportError("scopes");
  }
  if (typeof token !== "string" || !token || typeof type !== "string" || type.toLowerCase() !== "bearer"
    || typeof duration !== "number" || !Number.isSafeInteger(duration) || duration <= 0) {
    throw new GoogleImportError("unavailable");
  }
  return { token, expiresAt: Math.floor(Date.now() / 1000) + Math.min(duration, 3600) };
}

function plainLine(value: unknown, length: number) {
  return typeof value === "string" ? value.replace(/[\x00-\x1f\x7f]/g, " ").trim().slice(0, length) : "";
}

function opaqueId(value: unknown) {
  return typeof value === "string" && value.length > 0 && value.length <= 4096 && !/[\x00-\x1f\x7f]/.test(value)
    ? value : null;
}

async function googlePage(url: URL, token: string, cursor: string | null) {
  if (cursor) url.searchParams.set("pageToken", cursor);
  const data = await googleJson(url, { headers: { Authorization: `Bearer ${token}` } });
  const next = opaqueId(data.nextPageToken);
  if ((data.items !== undefined && !Array.isArray(data.items))
    || (data.nextPageToken && !next) || (next && next === cursor)) {
    throw new GoogleImportError("unavailable");
  }
  return { items: (data.items ?? []) as unknown[], next };
}

export async function listGoogleCalendars(token: string, cursor: string | null) {
  const url = new URL(`${api}/users/me/calendarList`);
  url.search = new URLSearchParams({
    minAccessRole: "reader", maxResults: "100", fields: "nextPageToken,items(id,summary,summaryOverride,timeZone,primary)",
  }).toString();
  const page = await googlePage(url, token, cursor);
  const calendars: GoogleCalendar[] = [];
  for (const item of page.items) {
    const entry = record(item);
    const id = opaqueId(entry?.id);
    if (!entry || !id) continue;
    calendars.push({
      id, name: plainLine(entry.summaryOverride, 160) || plainLine(entry.summary, 160) || "Calendar",
      timeZone: parseTimeZone(entry.timeZone) ?? "UTC", primary: entry.primary === true,
    });
  }
  return { calendars, next: page.next };
}

export function importWindow(first: CalendarDay, last: CalendarDay, timeZone: string): DateWindow {
  const end = last.add({ days: 1 });
  return {
    first, end, firstDay: dayNumber(first), endDay: dayNumber(end),
    startAt: startOfDay(first, timeZone), endAt: startOfDay(end, timeZone),
  };
}

function timestamp(value: unknown, timeZone?: string) {
  if (typeof value !== "string" || value.length > 64 || !/^\d{4}-\d{2}-\d{2}T/i.test(value)) return null;
  try {
    if (/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return Temporal.Instant.from(value).epochMilliseconds;
    return timeZone ? Temporal.PlainDateTime.from(value).toZonedDateTime(timeZone).epochMilliseconds : null;
  } catch {
    return null;
  }
}

function eventRange(entry: Record<string, unknown>, calendar: GoogleCalendar, window: DateWindow): EventRange | null {
  const start = record(entry.start);
  const end = record(entry.end);
  if (!start || !end) return null;
  if (start.date !== undefined || end.date !== undefined) {
    const first = parseCalendarDay(start.date);
    const last = parseCalendarDay(end.date);
    if (!first || !last) return null;
    const startDay = dayNumber(first);
    const endDay = dayNumber(last);
    if (endDay <= startDay || startDay >= window.endDay || endDay <= window.firstDay) return null;
    return { startDay, endDay, startAt: null, endAt: null, timeZone: null };
  }
  const timeZone = parseTimeZone(start.timeZone) ?? calendar.timeZone;
  const startAt = timestamp(start.dateTime, timeZone);
  const endAt = timestamp(end.dateTime, parseTimeZone(end.timeZone) ?? timeZone);
  if (startAt === null || endAt === null || endAt <= startAt || startAt >= window.endAt || endAt <= window.startAt) return null;
  return { startAt, endAt, timeZone, startDay: null, endDay: null };
}

export async function listGoogleEvents(token: string, calendar: GoogleCalendar, window: DateWindow, cursor: string | null) {
  const lower = Math.min(window.startAt, startOfDay(window.first, calendar.timeZone));
  const upper = Math.max(window.endAt, startOfDay(window.end, calendar.timeZone), lower + 1000);
  const url = new URL(`${api}/calendars/${encodeURIComponent(calendar.id)}/events`);
  url.search = new URLSearchParams({
    maxResults: "20", singleEvents: "true", showDeleted: "true", timeZone: calendar.timeZone,
    timeMin: new Date(lower).toISOString(), timeMax: new Date(upper).toISOString(),
    fields: "nextPageToken,items(id,status,updated,summary,location,description,start,end,recurringEventId,originalStartTime)",
  }).toString();
  const page = await googlePage(url, token, cursor);
  const items = new Map<string, GoogleEvent | GoogleCancellation>();
  for (const item of page.items) {
    const entry = record(item);
    const providerId = opaqueId(entry?.id);
    if (!entry || !providerId) continue;
    const updatedAt = timestamp(entry.updated);
    const previous = items.get(providerId);
    if (previous?.updatedAt != null && updatedAt !== null && previous.updatedAt > updatedAt) continue;
    if (entry.status === "cancelled") {
      items.set(providerId, { providerId, updatedAt });
      continue;
    }
    if (previous && !("title" in previous) && (updatedAt === null || updatedAt === previous.updatedAt)) continue;
    const range = eventRange(entry, calendar, window);
    if (!range || updatedAt === null) continue;
    const original = record(entry.originalStartTime);
    items.set(providerId, {
      ...range, providerId, updatedAt, title: plainLine(entry.summary, eventLimits.title) || "Untitled event",
      location: plainLine(entry.location, eventLimits.location),
      description: typeof entry.description === "string" ? entry.description.replaceAll("\0", "").slice(0, eventLimits.notes) : "",
      recurringId: opaqueId(entry.recurringEventId),
      originalStart: plainLine(original?.date ?? original?.dateTime, 96) || null,
    });
  }
  const events: GoogleEvent[] = [];
  const cancellations: GoogleCancellation[] = [];
  for (const item of items.values()) ("title" in item ? events.push(item) : cancellations.push(item));
  return { events, cancellations, skipped: page.items.length - items.size, next: page.next };
}
