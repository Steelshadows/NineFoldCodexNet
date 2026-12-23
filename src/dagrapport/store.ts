import type { Session } from "../auth";
import { prepareCalendarEvent, type CalendarEvent, type EventInput } from "../calendar/events";
import { calendarKey } from "../calendar/paths";
import type { ReportContent, ReportEntry, ReportTiming } from "./fields";
import { reportKey } from "./paths";

export type ReportLink =
  | { kind: "stored"; id: string | null }
  | { kind: "appointment"; event: CalendarEvent }
  | { kind: "new"; id: string; event: EventInput };

type ReportRow = Omit<ReportEntry, "timing"> & { timing: string | null };
const columns = "id, report_day AS day, title, mood, spoons, note, event_id AS eventId, revision, timing";

function decodeReport(row: ReportRow): ReportEntry {
  return { ...row, timing: row.timing === null ? null : JSON.parse(row.timing) as ReportTiming };
}

export async function listReports(db: D1Database, owner: string, first: number, last = first) {
  const rows = await db.prepare(`
    SELECT ${columns} FROM daily_reports
    WHERE owner_id = ? AND report_day BETWEEN ? AND ?
    ORDER BY report_day, created_at DESC, rowid DESC
  `).bind(owner, first, last).all<ReportRow>();
  return rows.results.map(decodeReport);
}

export async function listReportSpoonTotals(db: D1Database, owner: string, first: number, end: number) {
  const rows = await db.prepare(`
    SELECT report_day AS day, SUM(spoons) AS spoons
    FROM daily_reports
    WHERE owner_id = ? AND report_day >= ? AND report_day < ? AND spoons IS NOT NULL
    GROUP BY report_day
  `).bind(owner, first, end).all<{ day: number; spoons: number }>();
  return new Map(rows.results.map(({ day, spoons }) => [day, spoons]));
}

export async function getReport(db: D1Database, owner: string, id: string) {
  const row = await db.prepare(`SELECT ${columns} FROM daily_reports WHERE owner_id = ? AND id = ?`)
    .bind(owner, id).first<ReportRow>();
  return row ? decodeReport(row) : null;
}

export function reportForAppointment(db: D1Database, owner: string, day: number, event: string) {
  return db.prepare(`
    SELECT id FROM daily_reports WHERE owner_id = ? AND report_day = ? AND event_id = ? ORDER BY created_at, id LIMIT 1
  `).bind(owner, day, event).first<string>("id");
}

const activeReporter = `
  EXISTS (
    SELECT 1 FROM sessions s JOIN users u ON u.id = s.user_id AND u.active = 1
    JOIN account_app_access a ON a.account_id = s.user_id AND a.app_key = '${reportKey}'
    WHERE s.token_hash = ? AND s.user_id = ? AND s.expires_at > unixepoch()
  )
`;

function linkConditions(owner: string, link: ReportLink) {
  if (link.kind === "stored") return { sql: "", values: [] };
  if (link.kind === "new") return {
    sql: `AND EXISTS (SELECT 1 FROM account_app_access WHERE account_id = ? AND app_key = '${calendarKey}')`,
    values: [owner],
  };
  const { event } = link;
  const access = `
    AND EXISTS (
      SELECT 1 FROM account_app_access WHERE account_id = ? AND app_key IN ('${calendarKey}', 'spoon-planner')
    )
  `;
  if (event.repeat) {
    const { seriesId, day } = event.repeat;
    return {
      sql: `${access}
        AND EXISTS (SELECT 1 FROM calendar_series WHERE owner_id = ? AND id = ? AND revision = ?)
        AND NOT EXISTS (
          SELECT 1 FROM calendar_series_exclusions WHERE owner_id = ? AND series_id = ? AND first_day <= ? AND end_day > ?
        )
      `,
      values: [owner, owner, seriesId, event.revision, owner, seriesId, day, day],
    };
  }
  return {
    sql: `${access} AND EXISTS (
      SELECT 1 FROM calendar_events WHERE owner_id = ? AND id = ? AND revision = ? AND google_cancelled = 0
    )`,
    values: [owner, owner, event.id, event.revision],
  };
}

export async function saveReport(
  db: D1Database, session: Session, id: string, day: number, content: ReportContent, link: ReportLink, version: number | null,
) {
  const owner = session.userId;
  const eventId = link.kind === "appointment" ? link.event.id : link.id;
  const details = [content.title, content.mood, content.spoons, content.note, eventId, JSON.stringify(content.timing)];
  const linkCheck = linkConditions(owner, link);
  const access = [session.sessionHash, owner, ...linkCheck.values];
  const allowed = `${activeReporter} ${linkCheck.sql}`;
  const write = version === null ? db.prepare(`
    INSERT INTO daily_reports (owner_id, id, report_day, title, mood, spoons, note, event_id, timing, created_at)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, unixepoch() WHERE ${allowed}
    ON CONFLICT(owner_id, id) DO NOTHING
  `).bind(owner, id, day, ...details, ...access) : db.prepare(`
    UPDATE daily_reports SET title = ?, mood = ?, spoons = ?, note = ?, event_id = ?, timing = ?, revision = revision + 1
    WHERE owner_id = ? AND id = ? AND revision = ? AND ${allowed}
  `).bind(...details, owner, id, version, ...access);

  if (link.kind !== "new") return (await write.run()).meta.changes === 1;
  // The Calendar insert runs only if this batch saved the report.
  const [report] = await db.batch([write, prepareCalendarEvent(db, owner, link.id, link.event, true)]);
  return report.meta.changes === 1;
}

export async function deleteReport(db: D1Database, session: Session, entry: ReportEntry) {
  const result = await db.prepare(`
    DELETE FROM daily_reports WHERE owner_id = ? AND id = ? AND revision = ? AND ${activeReporter}
  `).bind(session.userId, entry.id, entry.revision, session.sessionHash, session.userId).run();
  return result.meta.changes === 1;
}
