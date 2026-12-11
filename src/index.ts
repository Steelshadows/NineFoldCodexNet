import { canAddPasskey, configuredOrigin, getSession, handleAuth, readJson, type Env } from "./auth";
import { appStore, dashboard, home, settings } from "./launcher-pages";
import { modules, modulePath, visibleModules } from "./modules";
import { account, administration, invitation, ownerSetup, page, signIn } from "./pages";
import { getPreferences, homeCatalog, parseAppearance, parseHomeLayout, saveAppearance, saveHomeLayout } from "./preferences";

const pagePaths = new Set(["/", "/dashboard", "/app-store", "/settings", "/account", "/admin", ...modules.map(modulePath)]);
const layoutPath = "/preferences/home";

function redirect(location: string) {
  return new Response(null, { status: 303, headers: { Location: location } });
}

async function route(request: Request, env: Env, origin: URL) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path.startsWith("/auth/")) return handleAuth(request, env, origin, path);
  const saving = request.method === "POST" && (path === "/settings" || path === layoutPath);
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

  const catalog = homeCatalog(session.role);
  if (saving && path === layoutPath) {
    const data = await readJson(request);
    const layout = data && parseHomeLayout(data, catalog);
    if (!layout) return Response.json({ error: "This Home layout is invalid." }, { status: 400 });
    const saved = await saveHomeLayout(env.DB, session.userId, layout.items, layout.revision);
    return saved ? Response.json({ revision: layout.revision + 1 })
      : Response.json({ error: "Home changed on another device. Reload before editing again." }, { status: 409 });
  }
  if (saving) {
    const appearance = parseAppearance(await request.formData());
    if (!appearance) return new Response("Choose a valid theme and wallpaper.", { status: 400 });
    await saveAppearance(env.DB, session.userId, appearance);
    return redirect("/settings?saved=1");
  }

  const preferences = await getPreferences(env.DB, session.userId, catalog);
  if (path === "/invite") return invitation(session, preferences);
  if (path === "/") return home(session, preferences, catalog);
  if (path === "/dashboard") return dashboard(session, preferences, catalog);
  if (path === "/app-store") return appStore(session, preferences);
  if (path === "/settings") return settings(session, preferences, url.searchParams.get("saved") === "1");
  if (path === "/account") return account(session, canAddPasskey(session), preferences);
  if (path === "/admin" && session.role === "administrator") return administration(session, preferences);

  const module = visibleModules(session.role).find((candidate) => modulePath(candidate) === path);
  if (module) return page(module.title, module.render(), { session, path, appearance: preferences });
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
