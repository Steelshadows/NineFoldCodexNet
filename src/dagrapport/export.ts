import { dayNumber, earliestDay, fromDayNumber, type CalendarDay } from "../calendar/dates";
import type { ModuleRequest } from "../modules";
import { page } from "../pages";
import { actualMoods, dayOnOrBefore, reportOrderTime, type ReportEntry } from "./fields";
import { reportExportPath, reportUrl } from "./paths";
import { listReports } from "./store";

function csvText(value: string) {
  // Keep user text inert when the CSV opens in a spreadsheet.
  const text = /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/u.test(value) ? `'${value}` : value;
  return `"${text.replaceAll('"', '""')}"`;
}

function csvRow(entry: ReportEntry) {
  const date = fromDayNumber(entry.day).toString();
  const { startTime, endTime, endDay } = entry.timing ?? {};
  const endDate = endDay == null ? date : fromDayNumber(endDay).toString();
  const mood = actualMoods.find(({ value }) => value === entry.mood)?.label ?? "";
  return [
    date, csvText(entry.title), startTime ? `${date}T${startTime}` : "", endTime ? `${endDate}T${endTime}` : "",
    mood, entry.spoons ?? "", csvText(entry.note), csvText(entry.eventId ?? ""),
  ].join(",");
}

export async function exportReports(
  { session, appearance, env: { DB: db } }: ModuleRequest, day: CalendarDay, today: CalendarDay, query: URLSearchParams,
) {
  const submitted = query.has("first") || query.has("last");
  const first = dayOnOrBefore(query.get("first"), today);
  const last = dayOnOrBefore(query.get("last"), today);
  if (first && last && first.toString() <= last.toString()) {
    const entries = await listReports(db, session.userId, dayNumber(first), dayNumber(last));
    entries.sort((a, b) => a.day - b.day || reportOrderTime(a.timing, a.day) - reportOrderTime(b.timing, b.day));
    const rows = ["Report date,Activity,Start,End,Actual mood,Actual spoons,Note,Linked appointment ID", ...entries.map(csvRow)];
    return new Response(`\uFEFF${rows.join("\r\n")}\r\n`, { headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="dagrapport-${first}-to-${last}.csv"`,
    } });
  }

  const monthEnd = day.with({ day: day.daysInMonth });
  const firstValue = first ?? day.with({ day: 1 });
  const lastValue = last ?? (monthEnd.toString() < today.toString() ? monthEnd : today);
  return page("Export Dagrapport", `
    <a class="back-link" href="${reportUrl(day)}">← Dagrapport</a>
    <section class="panel">
      <h1>Export reports</h1>
      <p>Download your logged activities as a CSV. The export includes both dates.</p>
      ${submitted ? '<p class="form-error" role="alert">Choose a valid date range ending today or earlier.</p>' : ""}
      <form class="report-date-form" method="get" action="${reportExportPath}">
        <input type="hidden" name="day" value="${day}">
        <div>
          <label for="report-export-first">First day</label>
          <input id="report-export-first" type="date" name="first" min="${earliestDay}" max="${today}" value="${firstValue}" required>
        </div>
        <div>
          <label for="report-export-last">Last day</label>
          <input id="report-export-last" type="date" name="last" min="${earliestDay}" max="${today}" value="${lastValue}" required>
        </div>
        <button type="submit">Download CSV</button>
      </form>
    </section>
  `, { session, appearance, path: reportExportPath, status: submitted ? 400 : 200 });
}
