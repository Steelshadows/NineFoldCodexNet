import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";

export interface Env {
  DB: D1Database;
  AUTH_LIMIT: RateLimit;
  APP_ORIGIN?: string;
}

export type Role = "administrator" | "member";

export interface Session {
  userId: string;
  role: Role;
  createdAt: number;
}

type ChallengeKind = "setup" | "sign-in" | "backup";

interface Challenge {
  value: string;
  user_id: string | null;
  setup_hash: string | null;
}

interface Passkey {
  id: string;
  user_id: string;
  public_key: string;
  counter: number;
}

const sessionLifetime = 24 * 60 * 60;
const challengeLifetime = 5 * 60;
const recentSignIn = 5 * 60;
const opaqueToken = /^[a-f0-9]{64}$/;

function now() {
  return Math.floor(Date.now() / 1000);
}

function token() {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hash(value: string) {
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
}

function cookieName(name: string, origin: URL) {
  return origin.protocol === "https:" ? `__Host-${name}` : name;
}

function readCookie(request: Request, name: string, origin: URL) {
  const prefix = `${cookieName(name, origin)}=`;
  const cookie = request.headers.get("Cookie")?.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  const value = cookie?.slice(prefix.length);
  return value && opaqueToken.test(value) ? value : null;
}

function cookie(name: string, value: string, maxAge: number, origin: URL) {
  const secure = origin.protocol === "https:" ? "; Secure" : "";
  return `${cookieName(name, origin)}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`;
}

export function configuredOrigin(request: Request, setting?: string) {
  const url = new URL(request.url);
  if (!setting) {
    return url.hostname === "localhost" || url.hostname === "127.0.0.1" ? new URL(url.origin) : null;
  }
  const expected = new URL(setting);
  return expected.protocol === "https:" && setting === expected.origin && url.origin === expected.origin
    ? expected : null;
}

export async function getSession(request: Request, db: D1Database, origin: URL) {
  const value = readCookie(request, "ninefold-session", origin);
  if (!value) return null;
  return db.prepare(`
    SELECT users.id AS userId, users.role, sessions.created_at AS createdAt
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ? AND users.active = 1
  `).bind(await hash(value), now()).first<Session>();
}

export function canAddPasskey(session: Session) {
  return session.createdAt > now() - recentSignIn;
}

async function saveChallenge(
  db: D1Database, kind: ChallengeKind, challenge: string, origin: URL,
  userId: string | null = null, setupHash: string | null = null,
) {
  const id = token();
  const time = now();
  await db.batch([
    db.prepare("DELETE FROM challenges WHERE expires_at <= ?").bind(time),
    db.prepare(`
      INSERT INTO challenges (id_hash, kind, value, user_id, setup_hash, expires_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(await hash(id), kind, challenge, userId, setupHash, time + challengeLifetime),
  ]);
  return cookie("ninefold-challenge", id, challengeLifetime, origin);
}

async function consumeChallenge(request: Request, db: D1Database, origin: URL, kind: ChallengeKind) {
  const id = readCookie(request, "ninefold-challenge", origin);
  if (!id) return null;
  return db.prepare(`
    DELETE FROM challenges WHERE id_hash = ? AND kind = ? AND expires_at > ?
    RETURNING value, user_id, setup_hash
  `).bind(await hash(id), kind, now()).first<Challenge>();
}

function reply(data: object, status = 200, cookies: string[] = []) {
  const headers = new Headers();
  for (const value of cookies) headers.append("Set-Cookie", value);
  return Response.json(data, { status, headers });
}

function failed(message: string, status = 400) {
  return reply({ error: message }, status);
}

async function registrationOptions(db: D1Database, origin: URL, userId: string) {
  const existing = await db.prepare("SELECT id FROM passkeys WHERE user_id = ?").bind(userId)
    .all<{ id: string }>();
  return generateRegistrationOptions({
    rpName: "NineFoldCodexNet",
    rpID: origin.hostname,
    userName: "NineFold account",
    userID: new TextEncoder().encode(userId),
    attestationType: "none",
    excludeCredentials: existing.results,
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
}

async function setupOptions(db: D1Database, origin: URL, code: unknown) {
  if (typeof code !== "string" || !opaqueToken.test(code)) {
    return failed("Enter a valid owner setup code.");
  }
  const digest = await hash(code);
  const setup = await db.prepare(`
    SELECT singleton FROM owner_setup
    WHERE token_hash = ? AND expires_at > ? AND NOT EXISTS (SELECT 1 FROM users)
  `).bind(digest, now()).first();
  if (!setup) return failed("This setup code is unavailable or has expired.");
  const userId = crypto.randomUUID();
  const options = await registrationOptions(db, origin, userId);
  const challenge = await saveChallenge(db, "setup", options.challenge, origin, userId, digest);
  return reply(options, 200, [challenge]);
}

async function completeRegistration(
  request: Request, db: D1Database, origin: URL, kind: "setup" | "backup",
  response: unknown, session?: Session,
) {
  const challenge = await consumeChallenge(request, db, origin, kind);
  if (!challenge?.user_id || (kind === "backup" && challenge.user_id !== session?.userId)) {
    return failed("This passkey request expired. Start again.");
  }
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: response as RegistrationResponseJSON,
      expectedChallenge: challenge.value,
      expectedOrigin: origin.origin,
      expectedRPID: origin.hostname,
      requireUserVerification: true,
    });
  } catch {
    return failed("The passkey could not be verified. Start again.");
  }
  if (!verification.verified) return failed("The passkey could not be verified. Start again.");
  const { credential } = verification.registrationInfo;
  const insertKey = db.prepare(`
    INSERT INTO passkeys (id, user_id, public_key, counter) VALUES (?, ?, ?, ?)
  `).bind(credential.id, challenge.user_id, isoBase64URL.fromBuffer(credential.publicKey), credential.counter);

  if (kind === "setup") {
    try {
      await db.batch([
        db.prepare(`
          INSERT INTO users (id, role)
          SELECT ?, 'administrator' FROM owner_setup
          WHERE token_hash = ? AND expires_at > ? AND NOT EXISTS (SELECT 1 FROM users)
        `).bind(challenge.user_id, challenge.setup_hash, now()),
        insertKey,
        db.prepare("DELETE FROM owner_setup WHERE token_hash = ?").bind(challenge.setup_hash),
      ]);
    } catch (error) {
      // If the guarded user insert did not run, the foreign key rolls back the batch.
      const current = await db.prepare(`
        SELECT singleton FROM owner_setup WHERE token_hash = ? AND expires_at > ?
          AND NOT EXISTS (SELECT 1 FROM users)
      `).bind(challenge.setup_hash, now()).first();
      if (!current) return failed("Owner setup is no longer available.", 409);
      throw error;
    }
  } else {
    await insertKey.run();
  }
  return reply({ ok: true }, 200, [cookie("ninefold-challenge", "", 0, origin)]);
}

async function signInOptions(db: D1Database, origin: URL) {
  const options = await generateAuthenticationOptions({
    rpID: origin.hostname,
    userVerification: "required",
  });
  const challenge = await saveChallenge(db, "sign-in", options.challenge, origin);
  return reply(options, 200, [challenge]);
}

async function completeSignIn(request: Request, db: D1Database, origin: URL, raw: unknown) {
  const challenge = await consumeChallenge(request, db, origin, "sign-in");
  if (!challenge) return failed("This sign-in request expired. Start again.");
  const response = raw as AuthenticationResponseJSON | null | undefined;
  if (typeof response?.id !== "string") return failed("The passkey could not be verified.", 401);
  const passkey = await db.prepare(`
    SELECT passkeys.* FROM passkeys JOIN users ON users.id = passkeys.user_id
    WHERE passkeys.id = ? AND users.active = 1
  `).bind(response.id).first<Passkey>();
  if (!passkey || response.response?.userHandle !==
      isoBase64URL.fromBuffer(new TextEncoder().encode(passkey.user_id))) {
    return failed("The passkey could not be verified.", 401);
  }
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge.value,
      expectedOrigin: origin.origin,
      expectedRPID: origin.hostname,
      requireUserVerification: true,
      credential: {
        id: passkey.id,
        publicKey: isoBase64URL.toBuffer(passkey.public_key),
        counter: passkey.counter,
      },
    });
  } catch {
    return failed("The passkey could not be verified.", 401);
  }
  if (!verification.verified) return failed("The passkey could not be verified.", 401);
  const counter = await db.prepare("UPDATE passkeys SET counter = ? WHERE id = ? AND counter = ?")
    .bind(verification.authenticationInfo.newCounter, passkey.id, passkey.counter).run();
  if (counter.meta.changes !== 1) return failed("Start a new sign-in request.", 409);

  const sessionToken = token();
  const time = now();
  const old = readCookie(request, "ninefold-session", origin);
  await db.batch([
    db.prepare("DELETE FROM sessions WHERE expires_at <= ? OR token_hash = ?")
      .bind(time, old ? await hash(old) : ""),
    db.prepare("INSERT INTO sessions VALUES (?, ?, ?, ?)")
      .bind(await hash(sessionToken), passkey.user_id, time, time + sessionLifetime),
  ]);
  return reply({ ok: true }, 200, [
    cookie("ninefold-session", sessionToken, sessionLifetime, origin),
    cookie("ninefold-challenge", "", 0, origin),
  ]);
}

const authRoutes = new Set([
  "/auth/setup/options", "/auth/setup/verify", "/auth/sign-in/options", "/auth/sign-in/verify",
  "/auth/backup/options", "/auth/backup/verify", "/auth/sign-out",
]);

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  let received = 0;
  let body = "";
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > 32_768) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
    const value: unknown = JSON.parse(body + decoder.decode());
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? value as Record<string, unknown> : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function handleAuth(request: Request, env: Env, origin: URL, path: string) {
  if (!authRoutes.has(path)) return failed("Page not found.", 404);
  if (request.method !== "POST") return failed("Use POST for this action.", 405);
  if (request.headers.get("Origin") !== origin.origin) return failed("Request origin is invalid.", 403);
  const { DB } = env;

  if (path === "/auth/sign-out") {
    const value = readCookie(request, "ninefold-session", origin);
    if (value) await DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await hash(value)).run();
    return new Response(null, {
      status: 303,
      headers: { Location: "/sign-in", "Set-Cookie": cookie("ninefold-session", "", 0, origin) },
    });
  }

  const clientIp = request.headers.get("CF-Connecting-IP") ?? "local";
  if (!(await env.AUTH_LIMIT.limit({ key: clientIp })).success) {
    return failed("Too many requests. Wait a minute and try again.", 429);
  }
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") {
    return failed("Expected a JSON request.", 415);
  }
  const data = await readJson(request);
  if (!data) return failed("Request body is invalid.");

  switch (path) {
    case "/auth/setup/options":
      return setupOptions(DB, origin, data.code);
    case "/auth/setup/verify":
      return completeRegistration(request, DB, origin, "setup", data.response);
    case "/auth/sign-in/options":
      return signInOptions(DB, origin);
    case "/auth/sign-in/verify":
      return completeSignIn(request, DB, origin, data.response);
    default: {
      const session = await getSession(request, DB, origin);
      if (!session || !canAddPasskey(session)) {
        return failed("Sign in again before adding a passkey.", 403);
      }
      if (path === "/auth/backup/verify") {
        return completeRegistration(request, DB, origin, "backup", data.response, session);
      }
      const options = await registrationOptions(DB, origin, session.userId);
      const challenge = await saveChallenge(DB, "backup", options.challenge, origin, session.userId);
      return reply(options, 200, [challenge]);
    }
  }
}
