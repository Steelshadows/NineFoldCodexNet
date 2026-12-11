import { canAddPasskey, configuredOrigin, getSession, handleAuth, readJson, type Env, type Session } from "./auth";
import { accessibleModules, accountAppGrants, changeAppAccess, getAppAccessAccount, listAppAccessAccounts } from "./app-access";
import { appDetails, appStore, dashboard, home, settings } from "./launcher-pages";
import { appStorePath, modules, modulePath, modulesForRole, type FeatureModule } from "./modules";
import { account, administration, appAccess, invitation, ownerSetup, page, signIn } from "./pages";
import {
  getPreferences, homeCatalog, homeHasApp, moduleTileId, parseAppearance, parseHomeLayout, removeHomeApp,
  saveAppearance, saveHomeLayout,
  type Appearance, type Preferences,
} from "./preferences";

const appRoutes = new Map(modules.map((module) => [modulePath(module), module]));
const storeRoutes = new Map(modules.map((module) => [appStorePath(module), module]));
const appAccessPath = "/admin/app-access";
const layoutPath = "/preferences/home";
const pagePaths = new Set([
  "/", "/dashboard", "/app-store", "/settings", "/account", "/admin", appAccessPath,
  ...appRoutes.keys(), ...storeRoutes.keys(),
]);
const formPaths = new Set(["/settings", layoutPath, appAccessPath, ...storeRoutes.keys()]);

function redirect(location: string) {
  return new Response(null, { status: 303, headers: { Location: location } });
}

async function handleAppAccess(request: Request, db: D1Database, session: Session, appearance: Appearance) {
  if (request.method === "POST") {
    const form = await request.formData();
    const accountId = form.get("account");
    const appKey = form.get("app");
    const action = form.get("access");
    if (typeof accountId !== "string" || (action !== "grant" && action !== "revoke")) {
      return new Response("Choose an account and an access action.", { status: 400 });
    }
    const selected = await getAppAccessAccount(db, accountId);
    if (!selected) return new Response("Account not found.", { status: 404 });
    const module = modulesForRole(selected.role).find((candidate) => candidate.key === appKey);
    if (!module) return new Response("This app is unavailable for the selected account.", { status: 400 });
    await changeAppAccess(db, selected.id, module.key, action === "grant", session.userId);
    return redirect(`${appAccessPath}?account=${encodeURIComponent(selected.id)}&saved=1`);
  }

  const query = new URL(request.url).searchParams;
  const accounts = await listAppAccessAccounts(db, session.userId);
  const accountId = query.get("account") ?? session.userId;
  const selected = accounts.find(({ id }) => id === accountId);
  if (!selected) {
    return page("Account not found", "<h1>Account not found</h1>", { session, appearance, status: 404 });
  }
  const grants = await accountAppGrants(db, selected.id);
  return appAccess(session, appearance, accounts, selected, modulesForRole(selected.role), grants, query.get("saved") === "1");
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
  if (!session) return redirect(`/sign-in?next=${encodeURIComponent(path)}`);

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
  if (saving && path === "/settings") {
    const appearance = parseAppearance(await request.formData());
    if (!appearance) return new Response("Choose a valid theme and wallpaper.", { status: 400 });
    await saveAppearance(env.DB, session.userId, appearance);
    return redirect("/settings?saved=1");
  }

  const preferences = await getPreferences(env.DB, session.userId, catalog);
  if (path === "/invite") return invitation(session, preferences);
  if (path === "/") return home(session, preferences, catalog);
  if (path === "/dashboard") return dashboard(session, preferences, apps);
  if (path === "/app-store") return appStore(session, preferences, apps);
  if (path === "/settings") return settings(session, preferences, url.searchParams.get("saved") === "1");
  if (path === "/account") return account(session, canAddPasskey(session), preferences);
  if (path === "/admin" && session.role === "administrator") return administration(session, preferences);
  if (path === appAccessPath && session.role === "administrator") {
    return handleAppAccess(request, env.DB, session, preferences);
  }

  const details = storeRoutes.get(path);
  const module = details ?? appRoutes.get(path);
  if (module && apps.includes(module)) {
    if (!details) return page(module.title, module.render(), { session, path, appearance: preferences });
    if (saving) return updateHomeShortcut(request, env.DB, session, preferences, details);
    const shortcut = url.searchParams.get("shortcut");
    const notice = shortcut === "added" ? "Added to Home." : shortcut === "removed" ? "Removed from Home." : "";
    return appDetails(session, preferences, details, notice);
  }
  return page("Access denied", "<h1>Access denied</h1>", { session, status: 403, appearance: preferences });
}

export default {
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
    response.headers.set("Referrer-Policy", "same-origin");
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set("Content-Security-Policy",
      "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    return response;
  },
};
