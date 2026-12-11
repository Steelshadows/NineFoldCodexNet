import type { Role, Session } from "./auth";
import { modulesForRole } from "./modules";

export interface AppAccessAccount {
  id: string;
  role: Role;
  active: number;
}

export async function accountAppGrants(db: D1Database, userId: string) {
  const grants = await db.prepare("SELECT app_key FROM account_app_access WHERE account_id = ?")
    .bind(userId).all<{ app_key: string }>();
  return new Set(grants.results.map(({ app_key }) => app_key));
}

export async function accessibleModules(db: D1Database, session: Session) {
  const grants = await accountAppGrants(db, session.userId);
  return modulesForRole(session.role).filter((module) => grants.has(module.key));
}

export async function listAppAccessAccounts(db: D1Database, administratorId: string) {
  const accounts = await db.prepare(`
    SELECT id, role, active FROM users ORDER BY (id = ?) DESC, role, id
  `).bind(administratorId).all<AppAccessAccount>();
  return accounts.results;
}

export async function getAppAccessAccount(db: D1Database, id: string) {
  return db.prepare("SELECT id, role, active FROM users WHERE id = ?").bind(id).first<AppAccessAccount>();
}

export async function changeAppAccess(
  db: D1Database, userId: string, appKey: string, grant: boolean, grantedBy: string,
) {
  if (grant) {
    await db.prepare(`
      INSERT INTO account_app_access (account_id, app_key, granted_by, granted_at)
      VALUES (?, ?, ?, unixepoch())
      ON CONFLICT(account_id, app_key) DO NOTHING
    `).bind(userId, appKey, grantedBy).run();
    return;
  }
  await db.prepare("DELETE FROM account_app_access WHERE account_id = ? AND app_key = ?")
    .bind(userId, appKey).run();
}
