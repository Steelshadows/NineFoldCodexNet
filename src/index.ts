import { canAddPasskey, configuredOrigin, getSession, handleAuth, type Env } from "./auth";
import { modules, modulePath, visibleModules } from "./modules";
import { account, administration, home, invitation, ownerSetup, page, signIn } from "./pages";

const pagePaths = new Set(["/", "/account", "/admin", ...modules.map(modulePath)]);

function redirect(location: string) {
  return new Response(null, { status: 303, headers: { Location: location } });
}

async function route(request: Request, env: Env, origin: URL) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path.startsWith("/auth/")) return handleAuth(request, env, origin, path);
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });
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
  if (path === "/invite") return invitation(await getSession(request, env.DB, origin));

  if (!pagePaths.has(path)) return page("Page not found", "<h1>Page not found</h1>", { status: 404 });
  const session = await getSession(request, env.DB, origin);
  if (!session) return redirect(`/sign-in?next=${encodeURIComponent(path)}`);

  if (path === "/") return home(session);
  if (path === "/account") return account(session, canAddPasskey(session));
  if (path === "/admin" && session.role === "administrator") return administration(session);

  const module = visibleModules(session.role).find((candidate) => modulePath(candidate) === path);
  if (module) return page(module.title, module.render(), { session, path });
  return page("Access denied", "<h1>Access denied</h1>", { session, status: 403 });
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
      const authRequest = new URL(request.url).pathname.startsWith("/auth/");
      response = authRequest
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
