import { dayNumber, parseCalendarDay, type CalendarDay } from "../calendar/dates";
import { eventLimits, validateEvent, type EventInput } from "../calendar/events";
import { moods, parseSpoonValue, type Mood } from "../spoon-planner/fields";

export const reportNoteLimit = 2000;

export interface ReportContent {
  title: string;
  mood: Mood | null;
  spoons: number | null;
  note: string;
}

export interface ReportEntry extends ReportContent {
  id: string;
  day: number;
  eventId: string | null;
  revision: number;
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

export function reportFields(day: CalendarDay, entry?: ReportEntry, appointment?: { id: string; title: string }): ReportFields {
  return {
    title: entry?.title ?? appointment?.title ?? "", mood: entry?.mood ?? "", spoons: entry?.spoons?.toString() ?? "",
    note: entry?.note ?? "", appointment: entry?.eventId ?? appointment?.id ?? "", lastDate: day.toString(),
    startTime: "", endTime: "",
  };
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

export function validateReport(fields: ReportFields): { report: ReportContent } | { error: string } {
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
  return { report: { title, note, mood, spoons } };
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
