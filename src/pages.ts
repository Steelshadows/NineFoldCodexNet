import { accountName, displayNameLength, type Account } from "./accounts";
import { invitationHours, type Session } from "./auth";
import { type FeatureModule } from "./modules";
import { defaultAppearance, type Appearance } from "./preferences";
import { manageSharingPath } from "./sharing/paths";

export function escape(text: string) {
  return text.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

export function redirect(location: string) {
  return new Response(null, { status: 303, headers: { Location: location } });
}

export function unreadIndicator(hasUnread = 0) {
  return hasUnread
    ? { description: ' aria-describedby="unread-notifications"', dot: '<span class="notification-dot" aria-hidden="true"></span>' }
    : { description: "", dot: "" };
}

function navLink(path: string, label: string, currentPath: string, hasUnread = 0) {
  const current = path === currentPath ? ' aria-current="page"' : "";
  const { description, dot } = unreadIndicator(hasUnread);
  return `<a href="${path}"${current}${description}>${escape(label)}${dot}</a>`;
}

export function page(
  title: string, content: string,
  { session, path = "", passkeys = false, status = 200, appearance = defaultAppearance, legalLinks = false }: {
    session?: Session | null; path?: string; passkeys?: boolean; status?: number; appearance?: Appearance; legalLinks?: boolean;
  } = {},
) {
  const { description, dot } = unreadIndicator(session?.hasUnreadNotifications);
  const navigation = session ? `
    ${dot ? '<span id="unread-notifications" class="visually-hidden">Unread notifications</span>' : ""}
    <details class="folding-menu">
      <summary${description}><span class="menu-icon" aria-hidden="true"></span>Menu${dot}</summary>
      <nav aria-label="Main navigation">
        ${navLink("/", "Home", path)}
        ${navLink("/dashboard", "Dashboard", path, session.hasUnreadNotifications)}
        ${navLink("/app-store", "App store", path)}
        ${navLink("/account", "Account", path)}
        ${session.role === "administrator" ? navLink("/admin", "Administration", path) : ""}
        ${navLink("/settings", "Settings", path)}
      </nav>
    </details>` : "";
  return new Response(`<!doctype html>
<html lang="en" data-theme="${appearance.theme}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(title)} · NineFold</title>
  <link rel="stylesheet" href="/site.css">
  ${passkeys ? '<script src="/passkeys.js" defer></script>' : ""}
  ${session ? '<script src="/launcher.js" defer></script>' : ""}
</head>
<body class="${session ? "signed-in" : "signed-out"}${path === "/" ? " home-page" : ""}"
  data-wallpaper="${appearance.wallpaper}">
  <a class="skip" href="#main">Skip to content</a>
  <header class="shell">
    <a class="brand" href="/"> <span class="mark" aria-hidden="true"></span>NineFold</a>
    ${navigation}
  </header>
  <main id="main" tabindex="-1">${content}</main>
  ${legalLinks ? `<footer class="legal-footer">
    <nav aria-label="Legal">
      <a href="/terms">Terms of Service</a>
      <a href="/privacy">Privacy Policy</a>
    </nav>
  </footer>` : ""}
</body>
</html>`, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

export function signIn(next: string, enrolled?: "owner" | "member") {
  const message = enrolled
    ? `Your ${enrolled} account is ready. Sign in with the passkey you just created.`
    : "Use your passkey to open NineFold.";
  return page("Sign in", `
    <section class="panel auth-panel">
      <h1>Sign in</h1>
      <p>${message}</p>
      <form method="post" data-passkey="sign-in" data-next="${escape(next)}">
        <button type="submit">Sign in with a passkey</button>
        <p id="feedback" role="status"></p>
      </form>
      <noscript>Enable JavaScript to use your passkey.</noscript>
    </section>`, { passkeys: true, legalLinks: true });
}

export function ownerSetup() {
  return page("Owner setup", `
    <section class="panel auth-panel">
      <h1>Set up owner access</h1>
      <p>Enter your one-time setup code and create a passkey on this device.</p>
      <form method="post" data-passkey="setup">
        <label for="code">Setup code</label>
        <input id="code" name="code" type="password" maxlength="64" required
          autocomplete="off" spellcheck="false">
        <button type="submit">Create passkey</button>
        <p id="feedback" role="status"></p>
      </form>
      <noscript>Enable JavaScript to create your passkey.</noscript>
    </section>`, { passkeys: true });
}

export function invitation(session: Session | null, appearance = defaultAppearance) {
  return page("Accept invitation", `
    <section class="panel auth-panel">
      <h1>Accept invitation</h1>
      ${session
        ? `<p>You’re already signed in. To create a separate account, open the invitation in a private window or sign out and reopen the link.</p>
          <a class="action" href="/account">Go to Account</a>`
        : `<p>Create a passkey to join NineFold.</p>
          <form method="post" data-passkey="invite">
            <button type="submit">Create passkey</button>
            <p id="feedback" role="status"></p>
          </form>
          <noscript>Enable JavaScript to create your passkey.</noscript>`}
    </section>`, { session, passkeys: !session, appearance });
}

export function account(session: Session, canAdd: boolean, appearance: Appearance) {
  return page("Account", `
    <h1>Account</h1>
    <section class="panel">
      <h2>Display name</h2>
      <p class="display-name">${escape(accountName(session))}</p>
      <a href="/settings#profile-settings">Change display name</a>
    </section>
    <section class="panel">
      <h2>Account ID</h2>
      <p>Use this ID when requesting app access or sharing with another person.</p>
      <code class="account-id" id="account-id">${escape(session.userId)}</code>
    </section>
    <section class="panel">
      <h2>App sharing</h2>
      <a class="action" href="${manageSharingPath}">Manage sharing</a>
    </section>
    <section class="panel">
      <h2>Passkeys</h2>
      <p>Add a backup passkey on a second device or security key to keep access if you lose your primary device.</p>
      ${canAdd ? `<form method="post" data-passkey="backup">
        <button type="submit">Add backup passkey</button>
        <p id="feedback" role="status"></p>
      </form><noscript>Enable JavaScript to add a passkey.</noscript>`
      : '<a class="action" href="/sign-in?next=/account">Sign in again to add a passkey</a>'}
    </section>
    <form method="post" action="/auth/sign-out">
      <button class="secondary" type="submit">Sign out</button>
    </form>`, { session, path: "/account", passkeys: canAdd, appearance });
}

export function administration(session: Session, appearance: Appearance) {
  return page("Administration", `
    <h1>Administration</h1>
    <section class="panel">
      <h2>Members and apps</h2>
      <div class="app-actions">
        <a class="action" href="/admin/app-access">Manage app access</a>
        <a class="secondary-link" href="/admin/notifications">Send notifications</a>
        <a class="secondary-link" href="/account">Manage your passkeys</a>
      </div>
    </section>
    <section class="panel">
      <h2>Member invitations</h2>
      <p>Create a private link for one person. The link can be used once and expires in ${invitationHours} hours.</p>
      <form method="post" action="/auth/invitations/create" id="create-invitation">
        <button type="submit">Create invitation</button>
      </form>
      <div id="issued-invitation" hidden>
        <p>Copy this link and share it privately with the person you want to invite.</p>
        <label for="invitation-link">Invitation link</label>
        <input id="invitation-link" type="text" readonly>
        <button type="button" class="secondary" id="copy-invitation">Copy link</button>
      </div>
      <p id="feedback" role="status"></p>
      <noscript>Enable JavaScript to create an invitation.</noscript>
    </section>`, { session, path: "/admin", passkeys: true, appearance });
}

export function displayNameField(profile: Pick<Account, "displayName" | "role">, autocomplete: "nickname" | "off") {
  return `<label for="display-name">Display name</label>
    <input id="display-name" name="display-name" type="text" maxlength="${displayNameLength}"
      value="${escape(profile.displayName ?? "")}" placeholder="${escape(accountName(profile))}"
      autocomplete="${autocomplete}" required>`;
}

export function appAccess(
  session: Session, appearance: Appearance, accounts: Account[],
  selected: Account, apps: readonly FeatureModule[], grants: ReadonlySet<string>, saved: string | null,
) {
  return page("App access", `
    <a class="back-link" href="/admin">← Administration</a>
    <h1>App access</h1>
    <section class="panel">
      <form method="get" action="/admin/app-access">
        <label for="access-account">Account</label>
        <div class="account-picker">
          <select id="access-account" name="account">
            ${accounts.map((account) => `<option value="${escape(account.id)}"${account.id === selected.id ? " selected" : ""}>
              ${escape(accountName(account))}${account.id === session.userId ? " (you)" : ""} · ${escape(account.id)}
            </option>`).join("")}
          </select>
          <button type="submit" class="secondary">View access</button>
        </div>
      </form>
      <p>${selected.role === "administrator" ? "Administrator" : "Member"}${selected.active ? "" : " · Suspended"}</p>
      <code class="account-id">${escape(selected.id)}</code>
    </section>
    ${selected.role === "member" ? `<section class="panel">
      <h2>Rename member</h2>
      ${saved === "name" ? '<p class="saved-status" role="status">Display name saved.</p>' : ""}
      <form class="display-name-form" method="post" action="/admin/app-access">
        <input type="hidden" name="account" value="${escape(selected.id)}">
        <input type="hidden" name="access" value="rename">
        ${displayNameField(selected, "off")}
        <button type="submit">Save display name</button>
      </form>
    </section>` : ""}
    <section class="panel">
      <h2>Apps</h2>
      ${saved === "1" ? '<p class="saved-status" role="status">App access saved.</p>' : ""}
      ${apps.length === 0 ? "<p>There are no apps for this account role.</p>" : `
        <ul class="app-access-list">
          ${apps.map((module) => {
            const granted = grants.has(module.key);
            return `<li><div><strong>${escape(module.title)}</strong><small>${granted ? "Allowed" : "Access required"}</small></div>
              <form method="post" action="/admin/app-access">
                <input type="hidden" name="account" value="${escape(selected.id)}">
                <input type="hidden" name="app" value="${escape(module.key)}">
                <button type="submit" class="secondary" name="access" value="${granted ? "revoke" : "grant"}"
                  aria-label="${granted ? "Revoke" : "Grant"} ${escape(module.title)} access">
                  ${granted ? "Revoke access" : "Grant access"}
                </button>
              </form></li>`;
          }).join("")}
        </ul>`}
    </section>
  `, { session, path: "/admin", appearance });
}
