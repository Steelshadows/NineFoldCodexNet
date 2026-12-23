import { accountName, type Account } from "../accounts";
import type { Session } from "../auth";
import { shareableModules, type ShareableModule } from "../modules";
import { sharedAppsKey } from "./paths";

export type ShareStatus = "pending" | "allowed" | "disallowed" | "revoked";
export type ShareDecision = "allow" | "disallow" | "disallow-and-block";

export function isShareDecision(value: unknown): value is ShareDecision {
  return value === "allow" || value === "disallow" || value === "disallow-and-block";
}

export interface SharingAccount {
  accountId: string;
  displayName: string | null;
  role: Account["role"];
}

interface ShareRow extends SharingAccount {
  id: string;
  appKey: string;
  status: ShareStatus;
}

export type OutgoingShare = ShareRow & { available: number };
export type ManagedShare = ShareRow;

export async function requestAppShare(
  db: D1Database, session: Session, ownerId: string, app: ShareableModule, submissionId: string,
) {
  const requestId = crypto.randomUUID();
  const noticeId = crypto.randomUUID();
  const role = app.role ?? null;
  const result = await db.batch([
    db.prepare(`
      INSERT INTO app_share_requests (id, owner_id, viewer_id, app_key, submission_id, requested_at)
      SELECT ?, owner.id, viewer.id, ?, ?, unixepoch()
      FROM users owner
      JOIN account_app_access owned ON owned.account_id = owner.id AND owned.app_key = ?
      JOIN users viewer ON viewer.id = ? AND viewer.active = 1
      JOIN sessions s ON s.user_id = viewer.id AND s.token_hash = ? AND s.expires_at > unixepoch()
      JOIN account_app_access reader ON reader.account_id = viewer.id AND reader.app_key = ?
      WHERE owner.id = ? AND owner.active = 1 AND owner.id <> viewer.id
        AND (? IS NULL OR owner.role = ?)
        AND NOT EXISTS (SELECT 1 FROM app_share_blocks WHERE owner_id = owner.id AND viewer_id = viewer.id)
      ON CONFLICT DO NOTHING
    `).bind(requestId, app.key, submissionId, app.key, session.userId, session.sessionHash, sharedAppsKey, ownerId, role, role),
    db.prepare(`
      INSERT INTO notifications (id, title, message, sent_at, sent_by, share_request_id)
      SELECT ?, 'Read-only access request', ?, unixepoch(), viewer_id, id
      FROM app_share_requests WHERE id = ?
    `).bind(noticeId, `${accountName(session)} requested read-only access to your ${app.title}.`, requestId),
    db.prepare(`
      INSERT INTO notification_recipients (account_id, notification_id)
      SELECT owner_id, ? FROM app_share_requests WHERE id = ?
    `).bind(noticeId, requestId),
  ]);
  if (result[0].meta.changes === 1) return "sent";

  const already = await db.prepare(`
    SELECT id FROM app_share_requests
    WHERE viewer_id = ? AND (submission_id = ? OR (owner_id = ? AND app_key = ? AND status IN ('pending', 'allowed')))
  `).bind(session.userId, submissionId, ownerId, app.key).first();
  return already ? "already" : "unavailable";
}

export async function listOutgoingShares(db: D1Database, viewerId: string) {
  const rows = await db.prepare(`
    SELECT share.id, share.app_key AS appKey, share.status, owner.id AS accountId,
      owner.display_name AS displayName, owner.role,
      (owner.active = 1 AND owned.account_id IS NOT NULL AND blocked.owner_id IS NULL) AS available
    FROM app_share_requests share
    JOIN users owner ON owner.id = share.owner_id
    LEFT JOIN account_app_access owned ON owned.account_id = owner.id AND owned.app_key = share.app_key
    LEFT JOIN app_share_blocks blocked ON blocked.owner_id = owner.id AND blocked.viewer_id = share.viewer_id
    WHERE share.viewer_id = ? AND NOT EXISTS (
      SELECT 1 FROM app_share_requests later
      WHERE later.viewer_id = share.viewer_id AND later.owner_id = share.owner_id AND later.app_key = share.app_key
        AND later.rowid > share.rowid
    )
    ORDER BY share.requested_at DESC, share.rowid DESC
  `).bind(viewerId).all<OutgoingShare>();
  return rows.results;
}

const allowedShares = `
    SELECT share.id, share.app_key AS appKey, share.status, owner.id AS accountId,
      owner.display_name AS displayName, owner.role
    FROM app_share_requests share
    JOIN users owner ON owner.id = share.owner_id AND owner.active = 1
    JOIN account_app_access owned ON owned.account_id = owner.id AND owned.app_key = share.app_key
    JOIN account_app_access reader ON reader.account_id = share.viewer_id AND reader.app_key = ?
    WHERE share.viewer_id = ? AND share.status = 'allowed'
      AND NOT EXISTS (
        SELECT 1 FROM app_share_blocks WHERE owner_id = share.owner_id AND viewer_id = share.viewer_id
      )
`;

export function getAllowedShare(db: D1Database, viewerId: string, id: string) {
  return db.prepare(`${allowedShares} AND share.id = ?`)
    .bind(sharedAppsKey, viewerId, id).first<ShareRow>();
}

export function getCompanionShare(db: D1Database, viewerId: string, shareId: string, appKey: string) {
  return db.prepare(`
    WITH allowed AS (${allowedShares})
    SELECT companion.id FROM allowed original
    JOIN allowed companion ON companion.accountId = original.accountId
    WHERE original.id = ? AND companion.appKey = ?
  `).bind(sharedAppsKey, viewerId, shareId, appKey).first<string>("id");
}

export async function listManagedShares(db: D1Database, ownerId: string) {
  const [shares, blocks] = await Promise.all([
    db.prepare(`
      SELECT share.id, share.app_key AS appKey, share.status, viewer.id AS accountId,
        viewer.display_name AS displayName, viewer.role
      FROM app_share_requests share JOIN users viewer ON viewer.id = share.viewer_id
      WHERE share.owner_id = ? AND share.status IN ('pending', 'allowed')
      ORDER BY share.requested_at DESC, share.rowid DESC
    `).bind(ownerId).all<ManagedShare>(),
    db.prepare(`
      SELECT viewer.id AS accountId, viewer.display_name AS displayName, viewer.role
      FROM app_share_blocks block JOIN users viewer ON viewer.id = block.viewer_id
      WHERE block.owner_id = ? ORDER BY viewer.display_name, viewer.id
    `).bind(ownerId).all<SharingAccount>(),
  ]);
  return { shares: shares.results, blocks: blocks.results };
}

export async function notificationShareRequest(db: D1Database, owner: string, notification: string) {
  return db.prepare(`
    SELECT n.share_request_id AS id FROM notifications n
    JOIN notification_recipients r ON r.notification_id = n.id
    WHERE n.id = ? AND r.account_id = ? AND n.share_request_id IS NOT NULL
  `).bind(notification, owner).first<string>("id");
}

export async function decideAppShare(db: D1Database, session: Session, id: string, decision: ShareDecision) {
  const ownerId = session.userId;
  const request = await db.prepare(`
    SELECT id, app_key AS appKey, viewer_id AS viewerId FROM app_share_requests
    WHERE id = ? AND owner_id = ? AND status = 'pending'
  `).bind(id, ownerId).first<{ id: string; appKey: string; viewerId: string }>();
  if (!request) return "handled";
  const app = shareableModules().find((module) => module.key === request.appKey);
  const allow = decision === "allow";
  const block = decision === "disallow-and-block";
  if (allow && !app) return "unavailable";
  const role = app?.role ?? null;
  const noticeId = crypto.randomUUID();
  const claimed = "EXISTS (SELECT 1 FROM notifications WHERE id = ?)";
  const response = allow
    ? `${accountName(session)} allowed read-only access to ${app?.title ?? "this app"}. Open it in Shared apps.`
    : `Your request for read-only access to ${app?.title ?? "this app"} was disallowed.`;
  const result = await db.batch([
    db.prepare(`
      INSERT INTO notifications (id, title, message, sent_at, sent_by)
      SELECT ?, ?, ?, unixepoch(), share.owner_id
      FROM app_share_requests share
      JOIN users owner ON owner.id = share.owner_id AND owner.active = 1
      JOIN sessions s ON s.user_id = owner.id AND s.token_hash = ? AND s.expires_at > unixepoch()
      WHERE share.id = ? AND share.owner_id = ? AND share.status = 'pending'
        ${allow ? `AND (? IS NULL OR owner.role = ?)
          AND EXISTS (SELECT 1 FROM account_app_access WHERE account_id = owner.id AND app_key = share.app_key)
          AND EXISTS (
            SELECT 1 FROM users viewer JOIN account_app_access reader ON reader.account_id = viewer.id
            WHERE viewer.id = share.viewer_id AND viewer.active = 1 AND reader.app_key = ?
          )
          AND NOT EXISTS (SELECT 1 FROM app_share_blocks WHERE owner_id = share.owner_id AND viewer_id = share.viewer_id)` : ""}
    `).bind(noticeId, allow ? "Read-only access allowed" : "Read-only request disallowed", response, session.sessionHash,
      request.id, ownerId, ...(allow ? [role, role, sharedAppsKey] : [])),
    db.prepare(`
      UPDATE app_share_requests SET status = ?, decided_at = unixepoch()
      WHERE id = ? AND owner_id = ? AND status = 'pending' AND ${claimed}
    `).bind(allow ? "allowed" : "disallowed", request.id, ownerId, noticeId),
    db.prepare(`
      INSERT INTO notification_recipients (account_id, notification_id)
      SELECT ?, id FROM notifications WHERE id = ?
    `).bind(request.viewerId, noticeId),
    ...(block ? [
      db.prepare(`
        INSERT INTO app_share_blocks (owner_id, viewer_id)
        SELECT ?, ? WHERE ${claimed} ON CONFLICT DO NOTHING
      `).bind(ownerId, request.viewerId, noticeId),
      db.prepare(`
        UPDATE app_share_requests
        SET status = CASE status WHEN 'allowed' THEN 'revoked' ELSE 'disallowed' END, decided_at = unixepoch()
        WHERE owner_id = ? AND viewer_id = ? AND status IN ('pending', 'allowed') AND ${claimed}
      `).bind(ownerId, request.viewerId, noticeId),
    ] : []),
    db.prepare(`
      UPDATE notification_recipients SET read_at = COALESCE(read_at, unixepoch())
      WHERE account_id = ? AND ${claimed} AND notification_id IN (
        SELECT n.id FROM notifications n JOIN app_share_requests share ON share.id = n.share_request_id
        WHERE share.owner_id = ? AND (share.id = ? OR (? = 1 AND share.viewer_id = ?))
      )
    `).bind(ownerId, noticeId, ownerId, request.id, Number(block), request.viewerId),
  ]);
  if (result[0].meta.changes !== 1) return "unavailable";
  return block ? "blocked" : allow ? "allowed" : "disallowed";
}

export async function revokeAppShare(db: D1Database, ownerId: string, id: string) {
  await db.prepare(`
    UPDATE app_share_requests SET status = 'revoked', decided_at = unixepoch()
    WHERE owner_id = ? AND id = ? AND status = 'allowed'
  `).bind(ownerId, id).run();
}

export async function unblockAppRequests(db: D1Database, ownerId: string, viewerId: string) {
  await db.prepare("DELETE FROM app_share_blocks WHERE owner_id = ? AND viewer_id = ?")
    .bind(ownerId, viewerId).run();
}
