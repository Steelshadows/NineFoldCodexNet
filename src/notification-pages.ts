import { accountName, type Account } from "./accounts";
import type { Session } from "./auth";
import { notificationMessageLength, notificationTitleLength, type InboxNotification } from "./notifications";
import { escape, page } from "./pages";
import type { Appearance } from "./preferences";
import { shareRequestActions, shareStatusLabel } from "./sharing/pages";

export function dashboard(session: Session, appearance: Appearance, notifications: readonly InboxNotification[], notice = "") {
  const hasUnreadNotifications = notifications.some(({ readAt }) => readAt === null) ? 1 : 0;
  const cards = notifications.map((notice) => {
    const unread = notice.readAt === null;
    const sentAt = new Date(notice.sentAt * 1000).toISOString();
    return `<li class="panel notification-card${unread ? " unread" : ""}">
      <div class="notification-meta">
        <span class="notification-status">${unread ? "Unread" : "Read"}</span>
        <time datetime="${sentAt}" data-notification-time>${sentAt.slice(0, 10)}</time>
      </div>
      <h3 id="notification-${escape(notice.id)}">${escape(notice.title)}</h3>
      <p class="notification-message">${escape(notice.message)}</p>
      ${notice.shareStatus === "pending" && notice.shareApp && notice.shareViewer
        ? `<div class="notification-share">${shareRequestActions(notice.shareApp, notice.shareViewer, notice.id, "dashboard")}</div>`
        : notice.shareStatus ? `<p class="saved-status">${shareStatusLabel(notice.shareStatus)}</p>` : ""}
      <form method="post" action="/dashboard" class="app-actions">
        <input type="hidden" name="notification" value="${escape(notice.id)}">
        ${unread ? `<button type="submit" class="secondary" name="action" value="read"
          aria-describedby="notification-${escape(notice.id)}">Mark as read</button>` : ""}
        <button type="submit" class="secondary" name="action" value="dismiss"
          aria-describedby="notification-${escape(notice.id)}">Dismiss</button>
      </form>
    </li>`;
  }).join("");
  return page("Dashboard", `
    <h1>Dashboard</h1>
    ${notice ? `<p class="saved-status" role="status">${escape(notice)}</p>` : ""}
    <section class="dashboard-notifications" id="notifications" aria-labelledby="notifications-title">
      <h2 id="notifications-title">Notifications</h2>
      ${cards ? `<ul class="notification-list">${cards}</ul>` : '<p class="panel">No notifications.</p>'}
    </section>
  `, { session: { ...session, hasUnreadNotifications }, path: "/dashboard", appearance });
}

export function notificationComposer(
  session: Session, appearance: Appearance, accounts: Account[], notice: string, form?: FormData,
) {
  const title = form?.get("title");
  const message = form?.get("message");
  const allAccounts = form?.get("audience") === "all";
  const recipients = new Set(form?.getAll("recipient"));
  return page("Send notifications", `
    <a class="back-link" href="/admin">← Administration</a>
    <h1>Send notifications</h1>
    <form method="post" action="/admin/notifications" class="panel notification-composer">
      ${notice ? `<p class="${form ? "form-error" : "saved-status"}" role="${form ? "alert" : "status"}">${escape(notice)}</p>` : ""}
      <input type="hidden" name="notification" value="${crypto.randomUUID()}">
      <fieldset class="notification-audience">
        <legend>Recipients</legend>
        <div class="audience-options">
          <label><input type="radio" name="audience" value="selected"${allAccounts ? "" : " checked"}> Selected accounts</label>
          <label><input type="radio" name="audience" value="all"${allAccounts ? " checked" : ""}> All accounts</label>
        </div>
        <fieldset class="notification-accounts">
          <legend>Choose one or more accounts</legend>
          <div class="recipient-list">
            ${accounts.map((account) => `<label class="recipient-option">
              <input type="checkbox" name="recipient" value="${escape(account.id)}"${recipients.has(account.id) ? " checked" : ""}>
              <span>
                <strong>${escape(accountName(account))}${account.id === session.userId ? " (you)" : ""}${account.active ? "" : " · Suspended"}</strong>
                <small class="account-id">${escape(account.id)}</small>
              </span>
            </label>`).join("")}
          </div>
        </fieldset>
      </fieldset>
      <label for="notification-title">Title</label>
      <input type="text" name="title" id="notification-title" maxlength="${notificationTitleLength}" required
        value="${typeof title === "string" ? escape(title.slice(0, notificationTitleLength)) : ""}">
      <label for="notification-message">Message</label>
      <textarea name="message" id="notification-message" rows="5" maxlength="${notificationMessageLength}"
        required>${typeof message === "string" ? escape(message.slice(0, notificationMessageLength)) : ""}</textarea>
      <button type="submit">Send notification</button>
    </form>
  `, { session, path: "/admin", appearance, status: form ? 400 : 200 });
}
