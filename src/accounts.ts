import type { Role } from "./auth";

export interface Account {
  id: string;
  role: Role;
  active: number;
  displayName: string | null;
}

export const displayNameLength = 64;

export function accountName(account: Pick<Account, "displayName" | "role">) {
  return account.displayName ?? (account.role === "administrator" ? "Administrator" : "Member");
}

export function parseDisplayName(value: FormDataEntryValue | null) {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name.length > 0 && name.length <= displayNameLength && !/[\x00-\x1f\x7f]/.test(name) ? name : null;
}

export async function listAccounts(db: D1Database, viewerId: string) {
  const accounts = await db.prepare(`
    SELECT id, role, active, display_name AS displayName
    FROM users ORDER BY (id = ?) DESC, role, display_name COLLATE NOCASE, id
  `).bind(viewerId).all<Account>();
  return accounts.results;
}

export function getAccount(db: D1Database, id: string) {
  return db.prepare("SELECT id, role, active, display_name AS displayName FROM users WHERE id = ?")
    .bind(id).first<Account>();
}

export async function renameAccount(db: D1Database, id: string, role: Role, name: string) {
  const result = await db.prepare("UPDATE users SET display_name = ? WHERE id = ? AND role = ?")
    .bind(name, id, role).run();
  return result.meta.changes === 1;
}
