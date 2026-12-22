import { dayNumber, fromDayNumber, localDateTime, parseCalendarDay, type CalendarDay } from "../calendar/dates";
import { eventLimits, validateEvent, type EventInput, type EventSummary } from "../calendar/events";
import { moods, parseSpoonValue, type Mood } from "../spoon-planner/fields";

export const reportNoteLimit = 2000;

export interface ReportTiming {
  startTime: string | null;
  endTime: string | null;
  endDay: number | null;
}

export interface ReportContent {
  title: string;
  mood: Mood | null;
  spoons: number | null;
  note: string;
  timing: ReportTiming;
}

export interface ReportEntry extends Omit<ReportContent, "timing"> {
  id: string;
  day: number;
  eventId: string | null;
  revision: number;
  timing: ReportTiming | null;
}

export interface ReportFields {
  title: string;
  mood: string;
  spoons: string;
  note: string;
  appointment: string;
  lastDate: string;
  startTime: string;
  endTime: string;
}

export const actualMoods = moods.map((mood) => mood.value === "excited" ? { ...mood, label: "Excited" } : mood);

export function reportFields(
  entry?: ReportEntry, appointment?: { id: string; title: string }, originalTiming?: ReportTiming | null,
): ReportFields {
  const timing = entry?.timing ?? originalTiming;
  return {
    title: entry?.title ?? appointment?.title ?? "", mood: entry?.mood ?? "", spoons: entry?.spoons?.toString() ?? "",
    note: entry?.note ?? "", appointment: entry?.eventId ?? appointment?.id ?? "",
    lastDate: timing?.endDay == null ? "" : fromDayNumber(timing.endDay).toString(),
    startTime: timing?.startTime ?? "", endTime: timing?.endTime ?? "",
  };
}

export function appointmentTiming(event: EventSummary | undefined, day: CalendarDay, zone: string): ReportTiming | null {
  if (!event || event.startDay !== null) return null;
  const start = localDateTime(event.startAt, zone);
  const end = localDateTime(event.endAt, zone);
  const endDate = end.toPlainDate();
  return {
    startTime: start.toPlainDate().equals(day) ? start.toPlainTime().toString({ smallestUnit: "minute" }) : null,
    endTime: end.toPlainTime().toString({ smallestUnit: "minute" }),
    endDay: endDate.equals(day) ? null : dayNumber(endDate),
  };
}

export function reportOrderTime(timing: ReportTiming | null, reportDay: number) {
  const clock = timing?.startTime ?? timing?.endTime;
  if (!clock || !timing) return Number.MAX_SAFE_INTEGER;
  const day = timing.startTime ? reportDay : timing.endDay ?? reportDay;
  const [hours, minutes] = clock.split(":").map(Number);
  return (day - reportDay) * 1440 + hours * 60 + minutes;
}

export function readReportFields(form: FormData): ReportFields {
  const field = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value.trim() : "";
  };
  return {
    title: field("title"), mood: field("mood"), spoons: field("spoons"), note: field("note"),
    appointment: field("appointment"), lastDate: field("last-date"), startTime: field("start-time"), endTime: field("end-time"),
  };
}

export function validateReport(fields: ReportFields, day: CalendarDay): { report: ReportContent } | { error: string } {
  const { title, note } = fields;
  if (!title || title.length > eventLimits.title || /[\x00-\x1f\x7f]/.test(title)) {
    return { error: `Enter an activity of up to ${eventLimits.title} characters on one line.` };
  }
  const mood = actualMoods.find(({ value }) => value === fields.mood)?.value ?? null;
  const spoons = parseSpoonValue(fields.spoons);
  if ((fields.mood && mood === null) || (fields.spoons && spoons === null)
    || note.length > reportNoteLimit || note.includes("\0")) {
    return { error: "Choose a listed mood, a whole spoon value from −12 to +12, or leave those fields blank. Notes can be up to 2,000 characters." };
  }
  const { startTime, endTime, lastDate } = fields;
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  if ((startTime && !clock.test(startTime)) || (endTime && !clock.test(endTime))) {
    return { error: "Enter a valid start or end time." };
  }
  const endDate = endTime && lastDate ? parseCalendarDay(lastDate) : day;
  if (!endDate || endDate.toString() < day.toString()) {
    return { error: "Choose an end date on or after the report date." };
  }
  const sameDay = endDate.equals(day);
  if (sameDay && startTime && endTime && endTime < startTime) {
    return { error: "Choose an end time at or after the start time, or set a later end date." };
  }
  const timing = { startTime: startTime || null, endTime: endTime || null, endDay: sameDay ? null : dayNumber(endDate) };
  return { report: { title, note, mood, spoons, timing } };
}

export function retroactiveEvent(
  fields: ReportFields, day: CalendarDay, today: CalendarDay, zone: string, now: number,
): { event: EventInput } | { error: string } {
  const timed = Boolean(fields.startTime || fields.endTime);
  const result = validateEvent({
    title: fields.title, location: "", notes: "", allDay: !timed,
    startDate: day.toString(), endDate: fields.lastDate || day.toString(),
    startTime: fields.startTime, endTime: fields.endTime,
  }, zone);
  if ("error" in result) return result;
  const event = result.event;
  if (event.endDay !== null ? event.endDay - 1 > dayNumber(today) : event.endAt > now) {
    return { error: "Choose an end date or time that has already passed." };
  }
  return result;
}

export function dayOnOrBefore(value: string | null, today: CalendarDay) {
  const day = parseCalendarDay(value);
  return day && day.toString() <= today.toString() ? day : null;
}
