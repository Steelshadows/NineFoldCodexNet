import { dayNumber, dateForLabel, earliestOrdinal, latestOrdinal, millisecondsPerDay, parseCalendarDay } from "./dates";

export const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const repeatFrequencies = ["daily", "weekly", "monthly", "yearly"] as const;
export const monthlyPatterns = ["date", "weekday", "last-weekday"] as const;
export const repeatEndings = ["never", "date", "count"] as const;
export const repeatLimit = 999;

type Frequency = typeof repeatFrequencies[number];
type MonthlyPattern = typeof monthlyPatterns[number];
type Ending = typeof repeatEndings[number];

export interface RepeatFields {
  frequency: string;
  interval: string;
  days: number[];
  monthly: string;
  ending: string;
  until: string;
  count: string;
}

export interface RepeatRule {
  frequency: Frequency;
  interval: number;
  days: number[];
  monthly: MonthlyPattern;
  ending: Ending;
  count: number;
  lastDay: number;
}

export const noRepeat: RepeatFields = {
  frequency: "none", interval: "1", days: [], monthly: "date", ending: "never", until: "", count: "10",
};

export function repeatFields(rule: RepeatRule): RepeatFields {
  return {
    frequency: rule.frequency, interval: String(rule.interval), days: rule.days, monthly: rule.monthly,
    ending: rule.ending, until: rule.ending === "date" ? dateForLabel(rule.lastDay).toISOString().slice(0, 10) : "",
    count: String(rule.count || 10),
  };
}

export function readRepeatFields(form: FormData): RepeatFields {
  const field = (name: string, fallback: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : fallback;
  };
  return {
    frequency: field("repeat-frequency", "none"),
    interval: field("repeat-interval", "1"),
    days: form.getAll("repeat-day").map(Number),
    monthly: field("repeat-monthly", "date"),
    ending: field("repeat-ending", "never"),
    until: field("repeat-until", ""),
    count: field("repeat-count", "10"),
  };
}

function isOption<T extends string>(options: readonly T[], value: string): value is T {
  return options.some((option) => option === value);
}

function weekday(ordinal: number) {
  return dateForLabel(ordinal).getUTCDay() || 7;
}

function monthNumber(date: Date) {
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
}

function monthOrdinal(month: number, day: number) {
  const date = new Date(0);
  date.setUTCFullYear(Math.floor(month / 12), month % 12, day);
  return date.valueOf() / millisecondsPerDay;
}

// Inspect only the periods that can contain a date in the requested interval.
export function* repeatSlots(anchor: number, rule: RepeatRule, first: number, end: number, reverse = false) {
  const low = Math.max(anchor, first, earliestOrdinal);
  const high = Math.min(end - 1, rule.lastDay, latestOrdinal);
  if (high < low) return;

  const anchorDate = dateForLabel(anchor);
  const anchorMonth = monthNumber(anchorDate);
  const weekStart = anchor - weekday(anchor) + 1;
  const monthStep = rule.interval * (rule.frequency === "yearly" ? 12 : 1);
  const periodAt = (day: number) => {
    if (rule.frequency === "daily") return Math.floor((day - anchor) / rule.interval);
    if (rule.frequency === "weekly") return Math.floor((day - weekStart) / (7 * rule.interval));
    return Math.floor((monthNumber(dateForLabel(day)) - anchorMonth) / monthStep);
  };
  const firstPeriod = periodAt(low);
  const lastPeriod = periodAt(high);
  const step = reverse ? -1 : 1;
  for (let period = reverse ? lastPeriod : firstPeriod; period >= firstPeriod && period <= lastPeriod; period += step) {
    let slots: number[];
    if (rule.frequency === "daily") {
      slots = [anchor + period * rule.interval];
    } else if (rule.frequency === "weekly") {
      slots = rule.days.map((day) => weekStart + period * 7 * rule.interval + day - 1);
    } else {
      const month = anchorMonth + period * monthStep;
      const firstInMonth = monthOrdinal(month, 1);
      const lastInMonth = monthOrdinal(month + 1, 1) - 1;
      let slot = firstInMonth + anchorDate.getUTCDate() - 1;
      if (rule.frequency === "monthly") {
        const anchorWeekday = weekday(anchor);
        if (rule.monthly === "weekday") {
          slot = firstInMonth + (anchorWeekday - weekday(firstInMonth) + 7) % 7
            + 7 * Math.floor((anchorDate.getUTCDate() - 1) / 7);
        } else if (rule.monthly === "last-weekday") {
          slot = lastInMonth - (weekday(lastInMonth) - anchorWeekday + 7) % 7;
        }
      }
      slots = slot <= lastInMonth ? [slot] : [];
    }
    if (reverse) slots.reverse();
    for (const slot of slots) {
      if (slot >= low && slot <= high) yield slot;
    }
  }
}

export function validateRepeat(fields: RepeatFields, anchor: number): { rule: RepeatRule | null } | { error: string } {
  if (fields.frequency === "none") return { rule: null };
  const { frequency, monthly, ending } = fields;
  const interval = Number(fields.interval);
  if (!isOption(repeatFrequencies, frequency) || !isOption(monthlyPatterns, monthly) || !isOption(repeatEndings, ending)
    || !/^[0-9]{1,3}$/.test(fields.interval) || interval < 1 || interval > repeatLimit) {
    return { error: "Choose a repeat frequency and an interval from 1 to 999." };
  }
  const days = frequency === "weekly" ? [...new Set(fields.days)].sort((a, b) => a - b) : [];
  if (days.some((day) => !Number.isInteger(day) || day < 1 || day > 7)) {
    return { error: "Choose valid weekdays for the repeat." };
  }
  if (frequency === "weekly" && !days.length) days.push(weekday(anchor));
  if (frequency === "weekly" && !days.includes(weekday(anchor))) {
    return { error: "Include the start date’s weekday in the weekly repeat." };
  }
  if (frequency === "monthly" && monthly === "last-weekday" && monthNumber(dateForLabel(anchor + 7)) === monthNumber(dateForLabel(anchor))) {
    return { error: "Choose the last occurrence of that weekday in the start month." };
  }

  const rule: RepeatRule = { frequency, interval, days, monthly, ending, count: 0, lastDay: latestOrdinal };
  if (ending === "date") {
    const until = parseCalendarDay(fields.until);
    if (!until || dayNumber(until) < anchor) return { error: "Choose a repeat end date on or after the start date." };
    rule.lastDay = dayNumber(until);
  } else if (ending === "count") {
    const count = Number(fields.count);
    if (!/^[0-9]{1,3}$/.test(fields.count) || count < 1 || count > repeatLimit) {
      return { error: "Choose a repeat count from 1 to 999, including the first event." };
    }
    for (const slot of repeatSlots(anchor, rule, anchor, latestOrdinal + 1)) {
      if (++rule.count === count) {
        rule.lastDay = slot;
        break;
      }
    }
    if (rule.count !== count) return { error: "Choose fewer occurrences within the supported calendar dates." };
  }
  return { rule };
}
