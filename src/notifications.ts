import { isUuid } from "./ids";
import type { ShareStatus } from "./sharing/store";

export interface InboxNotification {
  id: string;
  title: string;
  message: string;
  sentAt: number;
  readAt: number | null;
  shareId: string | null;
  shareApp: string | null;
  shareViewer: string | null;
  shareStatus: ShareStatus | null;
}

interface NotificationDraft {
  id: string;
  title: string;
  message: string;
  recipients: "all" | string[];
}

export const notificationTitleLength = 100;
export const notificationMessageLength = 2000;

export function parseNotificationDraft(form: FormData): NotificationDraft | null {
  const id = form.get("notification");
  const title = form.get("title");
  const message = form.get("message");
  if (!isUuid(id) || typeof title !== "string" || typeof message !== "string") return null;
  const draft = { id, title: title.trim(), message: message.trim() };
  if (!draft.title || draft.title.length > notificationTitleLength || /[\x00-\x1f\x7f]/.test(draft.title)
    || !draft.message || draft.message.length > notificationMessageLength || draft.message.includes("\0")) return null;

  const audience = form.get("audience");
  if (audience === "all") return { ...draft, recipients: "all" };
  const recipients = [...new Set(form.getAll("recipient"))];
  if (audience !== "selected" || recipients.length === 0 || !recipients.every(isUuid)) return null;
  return { ...draft, recipients };
}

export async function sendNotification(db: D1Database, sender: string, draft: NotificationDraft) {
  const { id, title, message, recipients } = draft;
  const selection = recipients === "all" ? null : JSON.stringify(recipients);
  if (selection !== null) {
    const count = await db.prepare("SELECT count(*) AS count FROM users WHERE id IN (SELECT value FROM json_each(?))")
      .bind(selection).first<number>("count");
    if (count !== recipients.length) return "accounts-changed";
  }
  const delivery = selection === null
    ? db.prepare("INSERT INTO notification_recipients (account_id, notification_id) SELECT id, ? FROM users").bind(id)
    : db.prepare("INSERT INTO notification_recipients (account_id, notification_id) SELECT value, ? FROM json_each(?)")
      .bind(id, selection);
  try {
    await db.batch([
      db.prepare("INSERT INTO notifications (id, title, message, sent_at, sent_by) VALUES (?, ?, ?, unixepoch(), ?)")
        .bind(id, title, message, sender),
      delivery,
    ]);
  } catch (error) {
    // Reusing a submitted form must preserve the original delivery and audience.
    const sent = await db.prepare("SELECT id FROM notifications WHERE id = ? AND sent_by = ?").bind(id, sender).first();
    if (!sent) throw error;
    return "already-sent";
  }
  return "sent";
}

export async function listNotifications(db: D1Database, accountId: string) {
  const result = await db.prepare(`
    SELECT n.id, n.title, n.message, n.sent_at AS sentAt, r.read_at AS readAt,
      share.id AS shareId, share.app_key AS shareApp, share.viewer_id AS shareViewer, share.status AS shareStatus
    FROM notification_recipients r JOIN notifications n ON n.id = r.notification_id
    LEFT JOIN app_share_requests share ON share.id = n.share_request_id AND share.owner_id = r.account_id
    WHERE r.account_id = ? AND r.dismissed_at IS NULL
    ORDER BY n.sent_at DESC, n.rowid DESC
  `).bind(accountId).all<InboxNotification>();
  return result.results;
}

export async function updateNotification(db: D1Database, accountId: string, id: string, action: "read" | "dismiss") {
  const update = action === "read" ? "read_at = COALESCE(read_at, unixepoch())" : "dismissed_at = unixepoch()";
  await db.prepare(`
    UPDATE notification_recipients SET ${update}
    WHERE account_id = ? AND notification_id = ? AND dismissed_at IS NULL
  `).bind(accountId, id).run();
}
