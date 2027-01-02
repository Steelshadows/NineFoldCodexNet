import type { Session } from "../auth";
import type { CalendarEvent } from "../calendar/events";
import { earliestOrdinal } from "../calendar/dates";
import { parseOccurrenceId } from "../calendar/series";
import type { SpoonPlan } from "./fields";

type PlanSummary = Pick<SpoonPlan, "mood" | "spoons">;

type Preset = Omit<SpoonPlan, "revision"> & { first: number };
export type Scope = "one" | "future" | "all";

// Ascending start days partition the series. A preset lasts until the next boundary.
function inheritedPlan(presets: Preset[], day: number): SpoonPlan | null {
  let match: Preset | undefined;
  for (const item of presets) {
    if (item.first > day) break;
    match = item;
  }
  return match ? { mood: match.mood, note: match.note, spoons: match.spoons, revision: 0 } : null;
}

export async function listSpoonPlans(db: D1Database, owner: string, eventIds: string[]) {
  if (!eventIds.length) return new Map<string, PlanSummary>();
  const ids = JSON.stringify(eventIds);
  const rows = await db.prepare(`
    SELECT event_id AS eventId, mood, spoons FROM spoon_plans
    WHERE owner_id = ? AND event_id IN (SELECT value FROM json_each(?))
    UNION ALL
    SELECT series_id || '.' || occurrence_day AS eventId, mood, spoons FROM calendar_series_plans
    WHERE owner_id = ? AND series_id || '.' || occurrence_day IN (SELECT value FROM json_each(?))
  `).bind(owner, ids, owner, ids).all<PlanSummary & { eventId: string }>();
  const plans = new Map<string, PlanSummary>(rows.results.map(plan => [plan.eventId, plan]));
  const missing = eventIds.flatMap(id => {
    const key = !plans.has(id) && parseOccurrenceId(id);
    return key ? [{ id, ...key }] : [];
  });
  if (missing.length) {
    const series = await db.prepare(`
      SELECT id, presets FROM calendar_series WHERE owner_id = ? AND id IN (SELECT value FROM json_each(?))
    `).bind(owner, JSON.stringify([...new Set(missing.map(item => item.seriesId))])).all<{ id: string; presets: string }>();
    const defaults = new Map(series.results.map(row => [row.id, JSON.parse(row.presets) as Preset[]]));
    for (const item of missing) {
      const plan = inheritedPlan(defaults.get(item.seriesId) ?? [], item.day);
      if (plan) plans.set(item.id, { mood: plan.mood, spoons: plan.spoons });
    }
  }
  return plans;
}

export async function getSpoonPlan(db: D1Database, owner: string, eventId: string) {
  const occurrence = parseOccurrenceId(eventId);
  if (occurrence) {
    const explicit = await db.prepare(`
      SELECT mood, spoons, note, revision FROM calendar_series_plans
      WHERE owner_id = ? AND series_id = ? AND occurrence_day = ?
    `).bind(owner, occurrence.seriesId, occurrence.day).first<SpoonPlan>();
    if (explicit) return explicit;
    const row = await db.prepare("SELECT presets FROM calendar_series WHERE owner_id = ? AND id = ?")
      .bind(owner, occurrence.seriesId).first<{ presets: string }>();
    return row && inheritedPlan(JSON.parse(row.presets), occurrence.day);
  }
  return db.prepare("SELECT mood, spoons, note, revision FROM spoon_plans WHERE owner_id = ? AND event_id = ?")
    .bind(owner, eventId).first<SpoonPlan>();
}

const activePlanner = `
  JOIN account_app_access grants ON grants.account_id = event.owner_id AND grants.app_key = 'spoon-planner'
  JOIN sessions s ON s.user_id = event.owner_id AND s.token_hash = ? AND s.expires_at > unixepoch()
  JOIN users u ON u.id = event.owner_id AND u.active = 1
`;

export async function saveSpoonPlan(db: D1Database, session: Session, event: CalendarEvent, plan: SpoonPlan,
  scope: Scope = "one", force = false) {
  if ((force && scope === "one") || (!event.repeat && scope !== "one")) return false;
  if (event.repeat) {
    const { seriesId, day } = event.repeat;
    const save = db.prepare(`
      INSERT INTO calendar_series_plans (owner_id, series_id, occurrence_day, mood, spoons, note)
      SELECT event.owner_id, event.id, ?, ?, ?, ?
      FROM calendar_series event
      ${activePlanner}
      WHERE event.owner_id = ? AND event.id = ? AND event.revision = ?
        AND (? = 0 OR u.force_proliferate = 1)
        AND NOT EXISTS (
          SELECT 1 FROM calendar_series_exclusions WHERE owner_id = event.owner_id AND series_id = event.id
          AND first_day <= ? AND end_day > ?
        )
        AND (? = 0 OR EXISTS (
          SELECT 1 FROM calendar_series_plans WHERE owner_id = event.owner_id AND series_id = event.id AND occurrence_day = ?
        ))
      ON CONFLICT(owner_id, series_id, occurrence_day) DO UPDATE SET
        mood = excluded.mood, spoons = excluded.spoons, note = excluded.note, revision = calendar_series_plans.revision + 1
      WHERE calendar_series_plans.revision = ?
    `).bind(day, plan.mood, plan.spoons, plan.note, session.sessionHash, session.userId, seriesId, event.revision, Number(force),
      day, day, plan.revision, day, plan.revision);
    if (scope === "one") return (await save.run()).meta.changes === 1;

    const row = await db.prepare("SELECT presets FROM calendar_series WHERE owner_id = ? AND id = ? AND revision = ?")
      .bind(session.userId, seriesId, event.revision).first<{ presets: string }>();
    if (!row) return false;
    const presets: Preset[] = JSON.parse(row.presets);
    const first = scope === "all" ? earliestOrdinal : day;
    const next = { first, mood: plan.mood, spoons: plan.spoons, note: plan.note };
    // A normal save only extends coverage backwards into previously unplanned days.
    if (!force && presets.length && presets[0].first <= first) return (await save.run()).meta.changes === 1;
    const updated = force ? [...presets.filter(item => item.first < first), next] : [next, ...presets];
    const statements = [save, db.prepare(`
      UPDATE calendar_series SET presets = ?, revision = revision + 1
      WHERE owner_id = ? AND id = ? AND changes() = 1
    `).bind(JSON.stringify(updated), session.userId, seriesId)];
    if (force) statements.push(db.prepare(`
      UPDATE calendar_series_plans SET mood = ?, spoons = ?, note = ?, revision = revision + 1
      WHERE owner_id = ? AND series_id = ? AND occurrence_day >= ? AND occurrence_day != ? AND changes() = 1
    `).bind(plan.mood, plan.spoons, plan.note, session.userId, seriesId, first, day));
    const [saved] = await db.batch(statements);
    return saved.meta.changes === 1;
  }
  const result = await db.prepare(`
    INSERT INTO spoon_plans (owner_id, event_id, mood, spoons, note)
    SELECT event.owner_id, event.id, ?, ?, ?
    FROM calendar_events event
    ${activePlanner}
    WHERE event.owner_id = ? AND event.id = ? AND event.google_cancelled = 0
      AND (? = 0 OR EXISTS (
        SELECT 1 FROM spoon_plans current WHERE current.owner_id = event.owner_id AND current.event_id = event.id
      ))
    ON CONFLICT(owner_id, event_id) DO UPDATE SET
      mood = excluded.mood, spoons = excluded.spoons, note = excluded.note, revision = spoon_plans.revision + 1
    WHERE spoon_plans.revision = ?
  `).bind(plan.mood, plan.spoons, plan.note, session.sessionHash, session.userId, event.id, plan.revision, plan.revision).run();
  return result.meta.changes === 1;
}
