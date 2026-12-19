import { key as squareKey } from "./monument-square/model";
import { closeGame } from "./monument-square/store";
import type { Session } from "./auth";
import { modulesForRole, type FeatureModule } from "./modules";

export async function accountAppGrants(db: D1Database, userId: string) {
  const grants = await db.prepare("SELECT app_key FROM account_app_access WHERE account_id = ?")
    .bind(userId).all<{ app_key: string }>();
  return new Set(grants.results.map(({ app_key }) => app_key));
}

export async function accessibleModules(db: D1Database, session: Session) {
  const grants = await accountAppGrants(db, session.userId);
  return modulesForRole(session.role).filter((module) => grants.has(module.key));
}

export async function changeAppAccess(
  db: D1Database, userId: string, app: FeatureModule, grant: boolean, grantedBy: string,
) {
  if (grant) {
    const notificationId = crypto.randomUUID();
    await db.batch([
      db.prepare(`
        INSERT INTO notifications (id, title, message, sent_at, sent_by)
        SELECT ?, 'App access granted', ?, unixepoch(), ?
        WHERE NOT EXISTS (SELECT 1 FROM account_app_access WHERE account_id = ? AND app_key = ?)
      `).bind(notificationId, `An administrator granted you access to ${app.title}.`, grantedBy, userId, app.key),
      db.prepare(`
        INSERT INTO notification_recipients (account_id, notification_id)
        SELECT ?, id FROM notifications WHERE id = ?
      `).bind(userId, notificationId),
      db.prepare(`
        INSERT INTO account_app_access (account_id, app_key, granted_by, granted_at)
        VALUES (?, ?, ?, unixepoch())
        ON CONFLICT(account_id, app_key) DO NOTHING
      `).bind(userId, app.key, grantedBy),
    ]);
    return;
  }
  await db.prepare("DELETE FROM account_app_access WHERE account_id = ? AND app_key = ?")
    .bind(userId, app.key).run();
  if (app.key === squareKey) await closeGame(db, userId);
}
