import type { Session } from "../auth";
import type { CalendarEvent } from "../calendar/events";
import { parseOccurrenceId } from "../calendar/series";
import type { SpoonPlan } from "./fields";

type PlanSummary = Pick<SpoonPlan, "mood" | "spoons">;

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
  return new Map(rows.results.map((plan) => [plan.eventId, plan]));
}

export function getSpoonPlan(db: D1Database, owner: string, eventId: string) {
  const occurrence = parseOccurrenceId(eventId);
  if (occurrence) {
    return db.prepare(`
      SELECT mood, spoons, note, revision FROM calendar_series_plans
      WHERE owner_id = ? AND series_id = ? AND occurrence_day = ?
    `).bind(owner, occurrence.seriesId, occurrence.day).first<SpoonPlan>();
  }
  return db.prepare("SELECT mood, spoons, note, revision FROM spoon_plans WHERE owner_id = ? AND event_id = ?")
    .bind(owner, eventId).first<SpoonPlan>();
}

const activePlanner = `
  JOIN account_app_access grants ON grants.account_id = event.owner_id AND grants.app_key = 'spoon-planner'
  JOIN sessions s ON s.user_id = event.owner_id AND s.token_hash = ? AND s.expires_at > unixepoch()
  JOIN users u ON u.id = event.owner_id AND u.active = 1
`;

export async function saveSpoonPlan(db: D1Database, session: Session, event: CalendarEvent, plan: SpoonPlan) {
  if (event.repeat) {
    const { seriesId, day } = event.repeat;
    const result = await db.prepare(`
      INSERT INTO calendar_series_plans (owner_id, series_id, occurrence_day, mood, spoons, note)
      SELECT event.owner_id, event.id, ?, ?, ?, ?
      FROM calendar_series event
      ${activePlanner}
      WHERE event.owner_id = ? AND event.id = ? AND event.revision = ?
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
    `).bind(day, plan.mood, plan.spoons, plan.note, session.sessionHash, session.userId, seriesId, event.revision,
      day, day, plan.revision, day, plan.revision).run();
    return result.meta.changes === 1;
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
