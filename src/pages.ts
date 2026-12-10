import { invitationHours, type Session } from "./auth";
import { modulePath, visibleModules } from "./modules";

function escape(text: string) {
  return text.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

function navLink(path: string, label: string, currentPath: string) {
  const current = path === currentPath ? ' aria-current="page"' : "";
  return `<a href="${path}"${current}>${escape(label)}</a>`;
}

export function page(
  title: string, content: string,
  { session, path = "", passkeys = false, status = 200 }: {
    session?: Session | null; path?: string; passkeys?: boolean; status?: number;
  } = {},
) {
  const navigation = session ? `
    <nav aria-label="Main navigation">
      ${navLink("/", "Home", path)}
      ${visibleModules(session.role).map((module) => navLink(modulePath(module), module.title, path)).join("")}
      ${navLink("/account", "Account", path)}
      ${session.role === "administrator" ? navLink("/admin", "Administration", path) : ""}
    </nav>` : "";
  return new Response(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(title)} · NineFold</title>
  <link rel="stylesheet" href="/site.css">
  ${passkeys ? '<script src="/passkeys.js" defer></script>' : ""}
</head>
<body class="${session ? "signed-in" : "signed-out"}">
  <a class="skip" href="#main">Skip to content</a>
  <header class="shell">
    <a class="brand" href="/"> <span class="mark" aria-hidden="true"></span>NineFold</a>
    ${navigation}
  </header>
  <main id="main">${content}</main>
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
    </section>`, { passkeys: true });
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

export function invitation(session: Session | null) {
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
    </section>`, { session, passkeys: !session });
}

export function home(session: Session) {
  return page("Home", `
    <h1>Home</h1>
    <ul class="module-list">
      ${visibleModules(session.role).map((module) => `<li><a class="module-card" href="${modulePath(module)}">
        <span><strong>${escape(module.title)}</strong><span>${escape(module.description)}</span></span>
        <span aria-hidden="true">→</span>
      </a></li>`).join("")}
    </ul>`, { session, path: "/" });
}

export function account(session: Session, canAdd: boolean) {
  return page("Account", `
    <h1>Account</h1>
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
    </form>`, { session, path: "/account", passkeys: canAdd });
}

export function administration(session: Session) {
  return page("Administration", `
    <h1>Administration</h1>
    <section class="panel">
      <h2>Access</h2>
      <p>You are signed in as an administrator.</p>
      <a class="action" href="/account">Manage your passkeys</a>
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
    </section>`, { session, path: "/admin", passkeys: true });
}
