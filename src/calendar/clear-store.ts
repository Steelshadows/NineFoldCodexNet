import type { Session } from "../auth";
import { calendarDateWindow, parseCalendarDay } from "./dates";
import { exclusionForWindow } from "./series";
import { listCalendarSeries } from "./series-store";
import { includesNineFold, sourcePredicate, type CalendarSource } from "./sources";

export interface ClearSelection {
  source: string;
  firstDay: string;
  lastDay: string;
}

export interface ClearCriteria extends ClearSelection {
  calendar: CalendarSource;
  label: string;
  timeZone: string;
}

export function prepareCalendarClear(db: D1Database, session: Session, id: string, criteria: ClearCriteria) {
  return db.prepare(`
    INSERT INTO calendar_clear_requests (owner_id, session_hash, id, criteria, expires_at)
    VALUES (?, ?, ?, ?, unixepoch() + 600)
    ON CONFLICT(owner_id) DO UPDATE SET session_hash = excluded.session_hash, id = excluded.id,
      criteria = excluded.criteria, expires_at = excluded.expires_at, claim = NULL
  `).bind(session.userId, session.sessionHash, id, JSON.stringify(criteria)).run();
}

export async function getCalendarClear(db: D1Database, session: Session, id: string) {
  const row = await db.prepare(`
    SELECT criteria FROM calendar_clear_requests
    WHERE owner_id = ? AND session_hash = ? AND id = ? AND expires_at > unixepoch() AND claim IS NULL
  `).bind(session.userId, session.sessionHash, id).first<{ criteria: string }>();
  return row ? JSON.parse(row.criteria) as ClearCriteria : null;
}

const activeImport = `
  SELECT 1 FROM google_calendar_imports
  WHERE owner_id = ? AND stage != 'complete' AND expires_at > unixepoch()
`;

export async function calendarImportIsActive(db: D1Database, owner: string) {
  return await db.prepare(activeImport).bind(owner).first() !== null;
}

export async function commitCalendarClear(db: D1Database, session: Session, id: string, criteria: ClearCriteria) {
  const owner = session.userId;
  const claim = crypto.randomUUID();
  const native = includesNineFold(criteria.calendar);
  const first = parseCalendarDay(criteria.firstDay);
  const last = parseCalendarDay(criteria.lastDay);
  const window = calendarDateWindow(first, last?.add({ days: 1 }) ?? null, criteria.timeZone);
  const dated = first !== null || last !== null;
  const series = native && dated ? await listCalendarSeries(db, owner) : [];
  const exclusions = series.flatMap((item) => {
    const days = exclusionForWindow(item, window);
    return days ? [{ id: item.id, ...days }] : [];
  });
  const currentSeries = native && dated ? `
    AND (SELECT COUNT(*) FROM calendar_series WHERE owner_id = ?) = ?
    AND NOT EXISTS (
      SELECT id, revision FROM calendar_series WHERE owner_id = ?
      EXCEPT SELECT json_extract(value, '$.id'), json_extract(value, '$.revision') FROM json_each(?)
    )
  ` : "";
  const checkSeries = currentSeries
    ? [owner, series.length, owner, JSON.stringify(series.map(({ id, revision }) => ({ id, revision })))] : [];
  const mayClearGoogle = criteria.calendar.kind !== "native";
  const guard = "EXISTS (SELECT 1 FROM calendar_clear_requests WHERE owner_id = ? AND id = ? AND claim = ?)";
  const guardValues = [owner, id, claim];
  const filter = sourcePredicate(criteria.calendar);
  const instructions = [
    db.prepare(`
      UPDATE calendar_clear_requests SET claim = ?
      WHERE owner_id = ? AND session_hash = ? AND id = ? AND expires_at > unixepoch() AND claim IS NULL
      AND EXISTS (
        SELECT 1 FROM sessions s
        JOIN users u ON u.id = s.user_id AND u.active = 1
        JOIN account_app_access a ON a.account_id = s.user_id AND a.app_key = 'calendar'
        WHERE s.user_id = ? AND s.token_hash = ? AND s.expires_at > unixepoch()
      )
      ${mayClearGoogle ? `AND NOT EXISTS (${activeImport})` : ""}
      ${currentSeries}
    `).bind(claim, owner, session.sessionHash, id, owner, session.sessionHash, ...(mayClearGoogle ? [owner] : []), ...checkSeries),
    db.prepare(`
      DELETE FROM calendar_events
      WHERE owner_id = ? AND ${filter.sql} AND ${guard}
      AND (
        (start_day IS NOT NULL AND (? IS NULL OR end_day > ?) AND (? IS NULL OR start_day < ?))
        OR
        (start_at IS NOT NULL AND (? IS NULL OR end_at > ?) AND (? IS NULL OR start_at < ?)
          AND (? IS NULL OR ? IS NULL OR ? < ?))
      )
    `).bind(owner, ...filter.values, ...guardValues,
      window.firstDay, window.firstDay, window.endDay, window.endDay,
      window.firstAt, window.firstAt, window.endAt, window.endAt, window.firstAt, window.endAt, window.firstAt, window.endAt),
  ];
  if (native && !dated) {
    instructions.push(db.prepare(`DELETE FROM calendar_series WHERE owner_id = ? AND ${guard}`).bind(owner, ...guardValues));
  } else if (exclusions.length) {
    const ranges = JSON.stringify(exclusions);
    instructions.push(
      db.prepare(`
        INSERT INTO calendar_series_exclusions (owner_id, series_id, first_day, end_day)
        SELECT ?, json_extract(value, '$.id'), json_extract(value, '$.first'), json_extract(value, '$.end')
        FROM json_each(?) WHERE ${guard}
        ON CONFLICT(owner_id, series_id, first_day, end_day) DO NOTHING
      `).bind(owner, ranges, ...guardValues),
      db.prepare(`
        DELETE FROM calendar_series_plans WHERE owner_id = ? AND ${guard} AND EXISTS (
          SELECT 1 FROM json_each(?) range WHERE series_id = json_extract(range.value, '$.id')
          AND occurrence_day >= json_extract(range.value, '$.first') AND occurrence_day < json_extract(range.value, '$.end')
        )
      `).bind(owner, ...guardValues, ranges),
    );
  }
  instructions.push(db.prepare("DELETE FROM calendar_clear_requests WHERE owner_id = ? AND id = ? AND claim = ?").bind(...guardValues));
  const [claimed, events, repeats] = await db.batch(instructions);
  if (!claimed.meta.changes) return "changed";
  const removedSeries = native && !dated ? repeats.meta.changes : 0;
  return events.meta.changes + removedSeries + exclusions.length > 0 ? "cleared" : "empty";
}
