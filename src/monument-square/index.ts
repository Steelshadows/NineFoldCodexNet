import { readJson } from "../auth";
import type { ModuleRequest } from "../modules";
import { api, path } from "./model";
import { playGame } from "./store";
import shell from "./play.html";

export async function handleMonumentSquare({ request, env, appearance, session }: ModuleRequest) {
  const url = new URL(request.url);
  if (request.method === "GET" && url.pathname === path) {
    return new Response(shell.replace("THEME", appearance.theme), {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }
  if (request.method !== "POST" || url.pathname !== api) return new Response(null, { status: 405 });
  const data = request.headers.get("Content-Type")?.split(";")[0] === "application/json" && await readJson(request);
  if (!data || (data.action !== "join" && typeof data.play !== "string")) {
    return Response.json({ error: "Invalid game request." }, { status: 400 });
  }
  const snapshot = await playGame(env.DB, session, data);
  return snapshot ? Response.json(snapshot) : Response.json({ error: "The square is busy. Try again." }, { status: 409 });
}
