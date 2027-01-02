import type { EventInput } from "./events";
import type { RepeatRule } from "./repeat";
import type { CalendarSeries, DayRange } from "./series";

interface SeriesRow {
  id: string;
  event: string;
  rule: string;
  revision: number;
  exclusions: string;
  plannedFrom: number | null;
}

const seriesColumns = `
  series.id, series.event, series.repeat_rule AS rule, series.revision, json_extract(series.presets, '$[0].first') AS plannedFrom,
  (SELECT json_group_array(json_object('first', first_day, 'end', end_day) ORDER BY first_day, end_day)
    FROM calendar_series_exclusions WHERE owner_id = series.owner_id AND series_id = series.id) AS exclusions
`;

function decodeSeries(row: SeriesRow): CalendarSeries {
  return {
    id: row.id, revision: row.revision, event: JSON.parse(row.event) as EventInput, rule: JSON.parse(row.rule) as RepeatRule,
    plannedFrom: row.plannedFrom, exclusions: JSON.parse(row.exclusions) as DayRange[],
  };
}

export async function listCalendarSeries(db: D1Database, owner: string) {
  const rows = await db.prepare(`
    SELECT ${seriesColumns} FROM calendar_series series WHERE series.owner_id = ? ORDER BY series.id
  `).bind(owner).all<SeriesRow>();
  return rows.results.map(decodeSeries);
}

export async function getCalendarSeries(db: D1Database, owner: string, id: string) {
  const row = await db.prepare(`
    SELECT ${seriesColumns} FROM calendar_series series WHERE series.owner_id = ? AND series.id = ?
  `).bind(owner, id).first<SeriesRow>();
  return row ? decodeSeries(row) : null;
}

export async function createCalendarSeries(db: D1Database, owner: string, id: string, event: EventInput, rule: RepeatRule) {
  const result = await db.prepare(`
    INSERT INTO calendar_series (owner_id, id, event, repeat_rule) VALUES (?, ?, ?, ?)
    ON CONFLICT(owner_id, id) DO NOTHING
  `).bind(owner, id, JSON.stringify(event), JSON.stringify(rule)).run();
  return result.meta.changes === 1;
}

export async function updateCalendarSeries(
  db: D1Database, owner: string, current: CalendarSeries, event: EventInput, rule: RepeatRule,
) {
  const result = await db.prepare(`
    UPDATE calendar_series SET event = ?, repeat_rule = ?, revision = revision + 1
    WHERE owner_id = ? AND id = ? AND revision = ?
  `).bind(JSON.stringify(event), JSON.stringify(rule), owner, current.id, current.revision).run();
  return result.meta.changes === 1;
}

export async function deleteCalendarSeries(db: D1Database, owner: string, series: CalendarSeries) {
  const result = await db.prepare(`
    DELETE FROM calendar_series WHERE owner_id = ? AND id = ? AND revision = ?
  `).bind(owner, series.id, series.revision).run();
  return result.meta.changes === 1;
}

export async function excludeCalendarOccurrence(db: D1Database, owner: string, series: CalendarSeries, day: number) {
  const result = await db.batch([
    db.prepare(`
      INSERT INTO calendar_series_exclusions (owner_id, series_id, first_day, end_day)
      SELECT owner_id, id, ?, ? FROM calendar_series WHERE owner_id = ? AND id = ? AND revision = ?
      ON CONFLICT(owner_id, series_id, first_day, end_day) DO NOTHING
    `).bind(day, day + 1, owner, series.id, series.revision),
    db.prepare(`
      DELETE FROM calendar_series_plans WHERE owner_id = ? AND series_id = ? AND occurrence_day = ?
      AND EXISTS (SELECT 1 FROM calendar_series WHERE owner_id = ? AND id = ? AND revision = ?)
    `).bind(owner, series.id, day, owner, series.id, series.revision),
  ]);
  return result[0].meta.changes === 1;
}
