import { agentsPath, agentSettings, agentSettingsPath, readAgentData } from "./agents";
import { displayNameLength, getAccount, listAccounts, parseDisplayName, renameAccount } from "./accounts";
import { canAddPasskey, configuredOrigin, getSession, handleAuth, readJson, type Env, type Session } from "./auth";
import { accessibleModules, accountAppGrants, changeAppAccess } from "./app-access";
import { clearExpiredGoogleImports } from "./calendar/google-store";
import { googleCallbackPath } from "./calendar/paths";
import { isUuid } from "./ids";
import { appDetails, appStore, home, settings } from "./launcher-pages";
import { legalPage } from "./legal";
import { appStorePath, modules, modulePath, modulesForRole, type FeatureModule } from "./modules";
import { sweepSquare } from "./monument-square/store";
import { dashboard, notificationComposer } from "./notification-pages";
import { listNotifications, parseNotificationDraft, sendNotification, updateNotification } from "./notifications";
import { account, administration, appAccess, invitation, ownerSetup, page, redirect, signIn } from "./pages";
import {
  getAppearance, getPreferences, homeCatalog, homeHasApp, moduleTileId, parseAppearance, parseHomeLayout, removeHomeApp,
  saveAppearance, saveHomeLayout,
  type Appearance, type Preferences,
} from "./preferences";
import { handleManageSharing } from "./sharing";
import { sharingNotice } from "./sharing/pages";
import { manageSharingPath } from "./sharing/paths";
import { decideAppShare, isShareDecision, notificationShareRequest } from "./sharing/store";

const moduleRoutes = modules.flatMap((module) => {
  const form = "handle" in module;
  return [
    { path: modulePath(module), module, form },
    ...(form ? module.routes ?? [] : []).map((route) => ({ ...route, module })),
  ];
});
const appRoutes = new Map(moduleRoutes.map(({ path, module }) => [path, module]));
const storeRoutes = new Map(modules.map((module) => [appStorePath(module), module]));
const appAccessPath = "/admin/app-access";
const adminNotificationsPath = "/admin/notifications";
const layoutPath = "/preferences/home";
const pagePaths = new Set([
  "/", "/dashboard", "/app-store", "/settings", agentSettingsPath, "/account", "/admin", appAccessPath, adminNotificationsPath, manageSharingPath,
  ...appRoutes.keys(), ...storeRoutes.keys(),
]);
const moduleForms = moduleRoutes.filter(({ form }) => form).map(({ path }) => path);
const formPaths = new Set(["/dashboard", "/settings", agentSettingsPath, layoutPath, appAccessPath, adminNotificationsPath, manageSharingPath,
  ...storeRoutes.keys(), ...moduleForms]);
const invalidDisplayName = `Enter a display name between 1 and ${displayNameLength} characters on one line.`;

async function handleAppAccess(request: Request, db: D1Database, session: Session, appearance: Appearance) {
  if (request.method === "POST") {
    const form = await request.formData();
    const accountId = form.get("account");
    const action = form.get("access");
    if (typeof accountId !== "string" || (action !== "grant" && action !== "revoke" && action !== "rename")) {
      return new Response("Choose an account and an access action.", { status: 400 });
    }
    const accountPath = `${appAccessPath}?account=${encodeURIComponent(accountId)}`;
    if (action === "rename") {
      const name = parseDisplayName(form.get("display-name"));
      if (!name) return new Response(invalidDisplayName, { status: 400 });
      if (!await renameAccount(db, accountId, "member", name)) {
        return new Response("Member account not found.", { status: 404 });
      }
      return redirect(`${accountPath}&saved=name`);
    }

    const selected = await getAccount(db, accountId);
    if (!selected) return new Response("Account not found.", { status: 404 });
    const appKey = form.get("app");
    const module = modulesForRole(selected.role).find((candidate) => candidate.key === appKey);
    if (!module) return new Response("This app is unavailable for the selected account.", { status: 400 });
    await changeAppAccess(db, selected.id, module, action === "grant", session.userId);
    return redirect(`${accountPath}&saved=1`);
  }

  const query = new URL(request.url).searchParams;
  const accounts = await listAccounts(db, session.userId);
  const accountId = query.get("account") ?? session.userId;
  const selected = accounts.find(({ id }) => id === accountId);
  if (!selected) {
    return page("Account not found", "<h1>Account not found</h1>", { session, appearance, status: 404 });
  }
  const grants = await accountAppGrants(db, selected.id);
  return appAccess(session, appearance, accounts, selected, modulesForRole(selected.role), grants, query.get("saved"));
}

async function handleAdminNotifications(request: Request, db: D1Database, session: Session, appearance: Appearance) {
  if (request.method === "POST") {
    const form = await request.formData();
    const draft = parseNotificationDraft(form);
    const result = draft && await sendNotification(db, session.userId, draft);
    if (result === "sent" || result === "already-sent") {
      return redirect(`${adminNotificationsPath}?result=${result}`);
    }
    const notice = result === "accounts-changed" ? "An account is no longer available. Review your recipients."
      : "Choose recipients and enter a title and message within the field limits.";
    return notificationComposer(session, appearance, await listAccounts(db, session.userId), notice, form);
  }
  const result = new URL(request.url).searchParams.get("result");
  const notice = result === "sent" ? "Notification sent." : result === "already-sent" ? "This notification was already sent." : "";
  return notificationComposer(session, appearance, await listAccounts(db, session.userId), notice);
}

async function updateHomeShortcut(
  request: Request, db: D1Database, session: Session, preferences: Preferences, module: FeatureModule,
) {
  const shortcut = (await request.formData()).get("shortcut");
  if (shortcut !== "add" && shortcut !== "remove") {
    return new Response("Choose how this app should appear on Home.", { status: 400 });
  }
  const id = moduleTileId(module);
  const pinned = homeHasApp(preferences.items, id);
  const shouldPin = shortcut === "add";
  if (shouldPin !== pinned) {
    const items = shouldPin
      ? [...preferences.items, { id, wide: false }]
      : removeHomeApp(preferences.items, id);
    if (!await saveHomeLayout(db, session.userId, items, preferences.revision)) {
      return appDetails(session, preferences, module, "Home changed on another device. Reload before trying again.", 409);
    }
  }
  return redirect(`${appStorePath(module)}?shortcut=${shouldPin ? "added" : "removed"}`);
}

async function route(request: Request, env: Env, origin: URL) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path === agentsPath) return readAgentData(request, env, url.searchParams);
  if (path === "/terms" || path === "/privacy") return legalPage(request.method, path, env);
  if (path.startsWith("/auth/")) return handleAuth(request, env, origin, path);
  const saving = request.method === "POST" && formPaths.has(path);
  if (!saving && request.method !== "GET") return new Response("Method not allowed", { status: 405 });
  if (saving && request.headers.get("Origin") !== origin.origin) {
    return new Response("Request origin is invalid.", { status: 403 });
  }
  if (path === "/sign-in") {
    const next = url.searchParams.get("next") ?? "/";
    const enrolled = url.searchParams.get("setup") === "complete" ? "owner"
      : url.searchParams.get("invite") === "complete" ? "member" : undefined;
    return signIn(pagePaths.has(next) ? next : "/", enrolled);
  }
  if (path === "/setup") {
    const existing = await env.DB.prepare("SELECT id FROM users LIMIT 1").first();
    return existing ? redirect("/sign-in") : ownerSetup();
  }

  if (!saving && path !== "/invite" && !pagePaths.has(path)) {
    return page("Page not found", "<h1>Page not found</h1>", { status: 404 });
  }
  const session = await getSession(request, env.DB, origin);
  if (path === "/invite" && !session) return invitation(null);
  if (path === layoutPath && !session) {
    return Response.json({ error: "Sign in again before saving Home." }, { status: 401 });
  }
  if (!session) {
    const app = appRoutes.get(path);
    return redirect(`/sign-in?next=${encodeURIComponent(app ? modulePath(app) : path)}`);
  }

  if (path === "/dashboard") {
    if (saving) {
      const form = await request.formData();
      const id = form.get("notification");
      const action = form.get("action");
      if (isUuid(id) && isShareDecision(action)) {
        const requestId = await notificationShareRequest(env.DB, session.userId, id);
        const result = requestId ? await decideAppShare(env.DB, session, requestId, action) : "handled";
        return redirect(`/dashboard?sharing=${result}#notifications`);
      }
      if (!isUuid(id) || (action !== "read" && action !== "dismiss")) {
        return new Response("Choose a notification and an action.", { status: 400 });
      }
      await updateNotification(env.DB, session.userId, id, action);
      return redirect("/dashboard#notifications");
    }
    const [appearance, notifications] = await Promise.all([
      getAppearance(env.DB, session.userId),
      listNotifications(env.DB, session.userId),
    ]);
    return dashboard(session, appearance, notifications, sharingNotice(url.searchParams.get("sharing")));
  }
  if (path === manageSharingPath) {
    const appearance = await getAppearance(env.DB, session.userId);
    return handleManageSharing({ request, env, origin, session, appearance });
  }
  if (saving && path === "/settings") {
    const form = await request.formData();
    if (form.has("display-name")) {
      const name = parseDisplayName(form.get("display-name"));
      if (!name) return new Response(invalidDisplayName, { status: 400 });
      if (!await renameAccount(env.DB, session.userId, session.role, name)) {
        return new Response("Account unavailable.", { status: 403 });
      }
      return redirect("/settings?saved=name");
    }
    const appearance = parseAppearance(form);
    if (!appearance) return new Response("Choose a valid theme and wallpaper.", { status: 400 });
    await saveAppearance(env.DB, session.userId, appearance);
    return redirect("/settings?saved=1");
  }

  const apps = await accessibleModules(env.DB, session);
  const catalog = homeCatalog(apps);
  if (saving && path === layoutPath) {
    const data = await readJson(request);
    const layout = data && parseHomeLayout(data, catalog);
    if (!layout) return Response.json({ error: "This Home layout is invalid." }, { status: 400 });
    const saved = await saveHomeLayout(env.DB, session.userId, layout.items, layout.revision);
    return saved ? Response.json({ revision: layout.revision + 1 })
      : Response.json({ error: "Home changed on another device. Reload before editing again." }, { status: 409 });
  }
  const preferences = await getPreferences(env.DB, session.userId, catalog);
  if (path === "/invite") return invitation(session, preferences);
  if (path === "/") return home(session, preferences, catalog);
  if (path === "/app-store") return appStore(session, preferences, apps);
  if (path === agentSettingsPath) return agentSettings(request, env.DB, session, preferences, origin);
  if (path === "/settings") return settings(session, preferences, url.searchParams.get("saved"));
  if (path === "/account") return account(session, canAddPasskey(session), preferences);
  if (path === "/admin" && session.role === "administrator") return administration(session, preferences);
  if (path === appAccessPath && session.role === "administrator") {
    return handleAppAccess(request, env.DB, session, preferences);
  }
  if (path === adminNotificationsPath && session.role === "administrator") {
    return handleAdminNotifications(request, env.DB, session, preferences);
  }

  const details = storeRoutes.get(path);
  const module = details ?? appRoutes.get(path);
  if (module && apps.includes(module)) {
    if (!details) {
      return "handle" in module ? module.handle({ request, env, origin, session, appearance: preferences })
        : page(module.title, module.render(), { session, path, appearance: preferences });
    }
    if (saving) return updateHomeShortcut(request, env.DB, session, preferences, details);
    const shortcut = url.searchParams.get("shortcut");
    const notice = shortcut === "added" ? "Added to Home." : shortcut === "removed" ? "Removed from Home." : "";
    return appDetails(session, preferences, details, notice);
  }
  return page("Access denied", "<h1>Access denied</h1>", { session, status: 403, appearance: preferences });
}

export default {
  async scheduled(_event: ScheduledController, env: Env) {
    await Promise.all([clearExpiredGoogleImports(env.DB), sweepSquare(env.DB)]);
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    let response: Response;
    try {
      const origin = configuredOrigin(request, env.APP_ORIGIN);
      response = origin
        ? await route(request, env, origin)
        : new Response("Site origin has not been configured for this address.", { status: 503 });
    } catch {
      const path = new URL(request.url).pathname;
      response = path.startsWith("/auth/") || path === layoutPath
        ? Response.json({ error: "The service is temporarily unavailable." }, { status: 500 })
        : new Response("The service is temporarily unavailable.", { status: 500 });
    }
    response.headers.set("Cache-Control", "no-store");
    const path = new URL(request.url).pathname;
    // The Settings forms need a same-origin policy so browsers send Origin on POST.
    const privateLink = path === agentsPath || path === googleCallbackPath;
    response.headers.set("Referrer-Policy", privateLink ? "no-referrer" : "same-origin");
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set("Content-Security-Policy",
      "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    return response;
  },
};
