import { Temporal } from "@js-temporal/polyfill";

export type CalendarDay = Temporal.PlainDate;

const epoch = Temporal.PlainDate.from("1970-01-01");
export const millisecondsPerDay = 86_400_000;
export const earliestDay = "0001-01-01";
export const latestDay = "9999-12-31";
export const earliestOrdinal = dayNumber(Temporal.PlainDate.from(earliestDay));
export const latestOrdinal = dayNumber(Temporal.PlainDate.from(latestDay));

export function parseCalendarDay(value: unknown): CalendarDay | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < earliestDay) return null;
  try {
    return Temporal.PlainDate.from(value);
  } catch {
    return null;
  }
}

export function dayNumber(day: CalendarDay) {
  return epoch.until(day).days;
}

export function fromDayNumber(value: number) {
  return epoch.add({ days: value });
}

export function dateForLabel(day: number) {
  return new Date(day * millisecondsPerDay);
}

export function calendarTimeZone(request: Request) {
  const cookies = request.headers.get("Cookie")?.split(/;\s*/) ?? [];
  const cookie = cookies.find((part) => part.startsWith("ninefold-time-zone="))
    ?? cookies.find((part) => part.startsWith("ninefold-calendar-zone="));
  if (!cookie) return "UTC";
  try {
    return parseTimeZone(decodeURIComponent(cookie.slice(cookie.indexOf("=") + 1))) ?? "UTC";
  } catch {
    return "UTC";
  }
}

export function parseTimeZone(value: unknown) {
  if (typeof value !== "string" || value.length > 128) return null;
  try {
    return new Intl.DateTimeFormat("en", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

export function startOfDay(day: CalendarDay, timeZone: string) {
  return day.toZonedDateTime(timeZone).epochMilliseconds;
}

export function calendarDateWindow(first: CalendarDay | null, end: CalendarDay | null, timeZone: string) {
  return {
    firstDay: first ? dayNumber(first) : null,
    endDay: end ? dayNumber(end) : null,
    firstAt: first ? startOfDay(first, timeZone) : null,
    endAt: end ? startOfDay(end, timeZone) : null,
  };
}

export type CalendarDateWindow = ReturnType<typeof calendarDateWindow>;

export function localDateTime(milliseconds: number, timeZone: string) {
  return Temporal.Instant.fromEpochMilliseconds(milliseconds).toZonedDateTimeISO(timeZone).toPlainDateTime();
}

export function todayIn(timeZone: string) {
  return Temporal.Now.plainDateISO(timeZone);
}

export function localInstant(day: CalendarDay, clock: string, timeZone: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)) return null;
  const local = day.toPlainDateTime(clock);
  const zoned = local.toZonedDateTime(timeZone, { disambiguation: "earlier" });
  return zoned.toPlainDateTime().equals(local) ? zoned.epochMilliseconds : null;
}
