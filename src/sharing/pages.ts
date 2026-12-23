import { accountName } from "../accounts";
import { calendarKey } from "../calendar/paths";
import { reportKey } from "../dagrapport/paths";
import { shareableModules, type ModuleRequest, type ShareableModule } from "../modules";
import { escape, page } from "../pages";
import { manageSharingPath, sharedAppsPath, sharedAppUrl, type SharedAppView } from "./paths";
import type { ManagedShare, OutgoingShare, SharingAccount, ShareStatus } from "./store";

const notices = new Map([
  ["sent", "Request sent to the other account’s Dashboard."],
  ["already", "An access request or permission already exists."],
  ["allowed", "Read-only access allowed."],
  ["disallowed", "Request disallowed."],
  ["blocked", "Request disallowed and account blocked."],
  ["handled", "This request has already been handled or is unavailable."],
  ["unavailable", "This request can’t be approved. You can disallow it or block the account."],
  ["revoked", "Shared access removed."],
  ["unblocked", "Account unblocked."],
]);

export function sharingNotice(result: string | null) {
  return notices.get(result ?? "") ?? "";
}

export function shareStatusLabel(status: ShareStatus) {
  const labels = { pending: "Awaiting a response", allowed: "Access allowed", disallowed: "Disallowed", revoked: "Access removed" };
  return labels[status];
}

export function sharedViewHeading(view: SharedAppView) {
  return `<div class="shared-view-heading">
    <a class="back-link" href="${sharedAppsPath}">← Shared apps</a>
    <p>Read-only · Shared by <strong>${escape(view.ownerName)}</strong></p>
  </div>`;
}

export function shareRequestActions(appKey: string, requester: string, id: string, source: "dashboard" | "account") {
  const app = shareableModules().find((module) => module.key === appKey);
  const dashboard = source === "dashboard";
  const path = dashboard ? "/dashboard" : manageSharingPath;
  const field = dashboard ? "notification" : "request";
  const includesSpoonView = appKey === calendarKey || appKey === reportKey;
  return `<p>Requesting account <code class="account-id">${escape(requester)}</code></p>
    ${app ? `<p>Allow shares ${escape(app.readOnly.scope)}.</p>` : ""}
    ${includesSpoonView ? "<p>Sharing both Calendar and Dagrapport with this account also shares your monthly spoon totals.</p>" : ""}
    <p>Blocking removes this account’s access to your apps and stops future requests.</p>
    <form method="post" action="${path}" class="app-actions" aria-label="Respond to access request">
      <input type="hidden" name="${field}" value="${escape(id)}">
      ${app ? '<button type="submit" name="action" value="allow">Allow</button>' : ""}
      <button type="submit" class="secondary" name="action" value="disallow">Disallow</button>
      <button type="submit" class="secondary share-block" name="action" value="disallow-and-block">Disallow and block</button>
    </form>`;
}

export function sharedApps(
  context: ModuleRequest, apps: ShareableModule[], requests: OutgoingShare[],
  options: { notice?: string; error?: string; account?: string; appKey?: string } = {},
) {
  const byKey = new Map(apps.map((app) => [app.key, app]));
  const rows = requests.map((share) => {
    const app = byKey.get(share.appKey);
    const open = share.status === "allowed" && share.available && app && (!app.role || app.role === share.role);
    return `<li>
      <div>
        <strong>${escape(app?.title ?? share.appKey)}</strong>
        ${open ? `<small>Shared by ${escape(accountName(share))}</small>`
          : `<small class="account-id">${escape(share.accountId)}</small>`}
        ${open ? "" : `<small>${share.status === "allowed" ? "Currently unavailable" : shareStatusLabel(share.status)}</small>`}
      </div>
      ${open ? `<a class="action" href="${escape(sharedAppUrl(share.id))}"
        aria-label="Open ${escape(app.title)} shared by ${escape(accountName(share))}">Open</a>` : ""}
    </li>`;
  }).join("");
  return page("Shared apps", `
    <div class="sharing-page">
      <header class="sharing-header">
        <h1>Shared apps</h1>
        <a class="secondary-link" href="${manageSharingPath}">Manage sharing</a>
      </header>
      ${options.notice ? `<p class="saved-status" role="status">${escape(options.notice)}</p>` : ""}
      <section class="panel">
        <h2>Request access</h2>
        ${options.error ? `<p class="form-error" role="alert">${escape(options.error)}</p>` : ""}
        <form method="post" action="${sharedAppsPath}" class="share-request-form">
          <input type="hidden" name="submission" value="${crypto.randomUUID()}">
          <label for="share-owner">Account ID</label>
          <input id="share-owner" name="owner" type="text" maxlength="36" required autocomplete="off" spellcheck="false"
            aria-describedby="share-owner-hint" value="${escape(options.account?.slice(0, 36) ?? "")}">
          <p class="share-hint" id="share-owner-hint">Ask the other person for the ID on their Account page.</p>
          <label for="share-app">App</label>
          <select id="share-app" name="app" required>
            <option value="">Choose an app</option>
            ${apps.map((app) => `<option value="${escape(app.key)}"${options.appKey === app.key ? " selected" : ""}>${escape(app.title)}</option>`).join("")}
          </select>
          <button type="submit">Request read-only access</button>
        </form>
      </section>
      <section class="panel">
        <h2>Your access</h2>
        ${rows ? `<ul class="sharing-list">${rows}</ul>` : "<p>Approved apps appear here when someone allows a request.</p>"}
      </section>
    </div>
  `, { session: context.session, appearance: context.appearance, path: sharedAppsPath, status: options.error ? 400 : 200 });
}

export function manageSharing(
  context: ModuleRequest, shares: ManagedShare[], blocks: SharingAccount[], notice: string,
) {
  const apps = new Map(shareableModules().map((app) => [app.key, app.title]));
  const pending = shares.filter((share) => share.status === "pending");
  const allowed = shares.filter((share) => share.status === "allowed");
  return page("Manage sharing", `
    <div class="sharing-page">
      <a class="back-link" href="/account">← Account</a>
      <h1>Manage sharing</h1>
      ${notice ? `<p class="saved-status" role="status">${escape(notice)}</p>` : ""}
      <section class="panel">
        <h2>Incoming requests</h2>
        ${pending.length ? `<ul class="sharing-request-list">
          ${pending.map((share) => `<li>
            <h3>${escape(accountName(share))} · ${escape(apps.get(share.appKey) ?? share.appKey)}</h3>
            ${shareRequestActions(share.appKey, share.accountId, share.id, "account")}
          </li>`).join("")}
        </ul>` : "<p>No pending requests.</p>"}
      </section>
      <section class="panel">
        <h2>People with access</h2>
        ${allowed.length ? `<ul class="sharing-list">
          ${allowed.map((share) => `<li>
            <div>
              <strong>${escape(accountName(share))} · ${escape(apps.get(share.appKey) ?? share.appKey)}</strong>
              <small class="account-id">${escape(share.accountId)}</small>
            </div>
            <form method="post" action="${manageSharingPath}">
              <input type="hidden" name="request" value="${escape(share.id)}">
              <button type="submit" class="secondary" name="action" value="revoke">Remove access</button>
            </form>
          </li>`).join("")}
        </ul>` : "<p>You have no active shares.</p>"}
      </section>
      <section class="panel">
        <h2>Blocked accounts</h2>
        ${blocks.length ? `<ul class="sharing-list">
          ${blocks.map((blocked) => `<li>
            <div>
              <strong>${escape(accountName(blocked))}</strong>
              <small class="account-id">${escape(blocked.accountId)}</small>
            </div>
            <form method="post" action="${manageSharingPath}">
              <input type="hidden" name="request" value="${escape(blocked.accountId)}">
              <button type="submit" class="secondary" name="action" value="unblock">Unblock</button>
            </form>
          </li>`).join("")}
        </ul>` : "<p>No accounts blocked.</p>"}
      </section>
    </div>
  `, { session: context.session, appearance: context.appearance, path: "/account" });
}
