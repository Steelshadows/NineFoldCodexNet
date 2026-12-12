import type { Session } from "../auth";
import type { SpoonPlan } from "./fields";

type PlanSummary = Pick<SpoonPlan, "mood" | "spoons">;

export async function listSpoonPlans(db: D1Database, owner: string, eventIds: string[]) {
  if (!eventIds.length) return new Map<string, PlanSummary>();
  const rows = await db.prepare(`
    SELECT event_id AS eventId, mood, spoons FROM spoon_plans
    WHERE owner_id = ? AND event_id IN (SELECT value FROM json_each(?))
  `).bind(owner, JSON.stringify(eventIds)).all<PlanSummary & { eventId: string }>();
  return new Map(rows.results.map((plan) => [plan.eventId, plan]));
}

export function getSpoonPlan(db: D1Database, owner: string, eventId: string) {
  return db.prepare("SELECT mood, spoons, note, revision FROM spoon_plans WHERE owner_id = ? AND event_id = ?")
    .bind(owner, eventId).first<SpoonPlan>();
}

export async function saveSpoonPlan(db: D1Database, session: Session, eventId: string, plan: SpoonPlan) {
  const result = await db.prepare(`
    INSERT INTO spoon_plans (owner_id, event_id, mood, spoons, note)
    SELECT event.owner_id, event.id, ?, ?, ?
    FROM calendar_events event
    JOIN account_app_access grants ON grants.account_id = event.owner_id AND grants.app_key = 'spoon-planner'
    JOIN sessions s ON s.user_id = event.owner_id AND s.token_hash = ? AND s.expires_at > unixepoch()
    JOIN users u ON u.id = event.owner_id AND u.active = 1
    WHERE event.owner_id = ? AND event.id = ? AND event.google_cancelled = 0
      AND (? = 0 OR EXISTS (
        SELECT 1 FROM spoon_plans current WHERE current.owner_id = event.owner_id AND current.event_id = event.id
      ))
    ON CONFLICT(owner_id, event_id) DO UPDATE SET
      mood = excluded.mood, spoons = excluded.spoons, note = excluded.note, revision = spoon_plans.revision + 1
    WHERE spoon_plans.revision = ?
  `).bind(plan.mood, plan.spoons, plan.note, session.sessionHash, session.userId, eventId, plan.revision, plan.revision).run();
  return result.meta.changes === 1;
}
