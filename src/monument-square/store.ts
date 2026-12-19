import { avenue, road } from "./routes";
import type { Session } from "../auth";
import { advance, close, command, join, lease, newPlayer, type Changes, type Motion, type Player } from "./game";
import { type Action, extendTower, key, modes, newWorld, siteNames, type World } from "./model";

interface Row { revision: number; world: string | null; player: string | null; seen: number | null }
interface BuilderRow { tag: string; name: string | null; score: number; state: string }
export interface Peer extends Motion { tag: string; name: string; job: string; action?: Action }
export interface Message { id: number; tag: string | null; name: string; time: number; body: string; flagged: number }
export interface Snapshot {
  now: number;
  world: World;
  player: Player;
  name: string;
  peers: Peer[];
  messages: Message[];
  leaders: { tag: string; name: string; score: number }[];
  admin: boolean;
  error?: string;
  deposits?: Changes["deposits"];
}
const day = 86_400_000;
const alias = (name: string | null, tag: string) => name || "Builder " + tag.slice(0, 4);
const grant = "JOIN account_app_access g ON g.account_id = b.account_id AND g.app_key = 'monument-square'";

async function social(db: D1Database, user: Session, now: number) {
  const admin = user.role === "administrator";
  const [present, chat, board] = await db.batch([
    db.prepare(`
      SELECT b.state, b.tag, u.display_name name FROM monument_builders b
      JOIN users u ON u.id = b.account_id AND u.active = 1 ${grant}
      WHERE b.seen_at > ? AND b.account_id <> ?
    `).bind(now - lease, user.userId),
    db.prepare(`
      SELECT m.id, b.tag, u.display_name name, m.sent_at time, m.message body,
        CASE WHEN ? THEN EXISTS(SELECT 1 FROM monument_reports r WHERE r.message_id = m.id) ELSE 0 END flagged
      FROM monument_messages m
      LEFT JOIN monument_builders b ON b.account_id = m.sender
      LEFT JOIN users u ON u.id = m.sender
      WHERE m.sent_at > ? ORDER BY m.id DESC LIMIT 50
    `).bind(Number(admin), now - day),
    db.prepare(`
      SELECT b.tag, u.display_name name, b.score FROM monument_builders b
      JOIN users u ON u.id = b.account_id AND u.active = 1 ${grant}
      WHERE b.score > 0 ORDER BY b.score DESC LIMIT 10
    `),
  ]);
  const peers: Peer[] = [];
  for (const row of present.results as unknown as BuilderRow[]) {
    const { play } = JSON.parse(row.state) as Player;
    if (!play) continue;
    const { trail, phase, paused, carry, order } = play;
    peers.push({ tag: row.tag, name: alias(row.name, row.tag), trail, phase, paused, carry, extras: play.extras, truck: order?.mode === "haul", facing: play.facing,
      action: play.plan?.steps[play.plan.index]?.action, job: order ? siteNames[order.site] + " · " + modes[order.mode] : "Exploring" });
  }
  const messages = (chat.results as unknown as Message[]).reverse().map(m => ({
    ...m, name: m.tag ? alias(m.name, m.tag) : "Square",
  }));
  const leaders = (board.results as unknown as BuilderRow[]).map(b => ({
    name: alias(b.name, b.tag), tag: b.tag, score: b.score,
  }));
  return { peers, messages, leaders, admin };
}

async function load(db: D1Database, id: string) {
  // A single statement reads the shared and personal state at the same revision.
  return (await db.prepare(`
    SELECT w.revision, w.state world, b.state player, b.seen_at seen
    FROM monument_world w LEFT JOIN monument_builders b ON b.account_id = ?
    WHERE w.id = 1
  `).bind(id).first<Row>())!;
}

interface Edit extends Changes {
  chat?: string;
  remove?: number;
  report?: number;
}

async function save(db: D1Database, id: string, row: Row, world: World, player: Player,
  edit: Edit, now: number, user?: Session) {
  // A fresh writer tag makes the entire batch a no-op on a lost race.
  // Never reuse a revision number alone to guard inserts on a retry.
  const writer = crypto.randomUUID();
  const authorized = user ? `AND EXISTS (
    SELECT 1 FROM account_app_access g JOIN users u ON u.id = g.account_id
    JOIN sessions s ON s.user_id = u.id
    WHERE u.active = 1 AND g.app_key = ? AND u.id = ? AND s.token_hash = ? AND s.expires_at > unixepoch()
  )` : "";
  const statements = [db.prepare(`
    UPDATE monument_world SET revision = revision + 1, writer = ?, state = ?
    WHERE id = 1 AND revision = ? ${authorized}
  `).bind(writer, JSON.stringify(world), row.revision, ...(user ? [key, id, user.sessionHash] : []))];
  const guard = "EXISTS (SELECT 1 FROM monument_world WHERE id = 1 AND writer = ?)";
  const write = (sql: string, ...args: (string | number | null)[]) =>
    statements.push(db.prepare(sql).bind(...args, writer));

  write(`INSERT INTO monument_builders (account_id, tag, state, score, seen_at)
    SELECT ?, ?, ?, ?, ? WHERE ${guard}
    ON CONFLICT(account_id) DO UPDATE SET state = excluded.state, score = excluded.score, seen_at = excluded.seen_at`,
    id, player.tag, JSON.stringify(player), player.total, player.play ? now : null);
  // A single catch-up can complete over 180 steps at level 99.
  if (edit.events.length) {
    write(`INSERT INTO monument_work (account_id, play_id, sequence, completed_at, detail)
      SELECT ?, json_extract(e.value, '$.session'), json_extract(e.value, '$.seq'),
        CAST(round(json_extract(e.value, '$.time')) AS INTEGER), e.value
      FROM json_each(?) AS e WHERE ${guard}`, id, JSON.stringify(edit.events));
  }
  if (row.seen !== null && player.receipt && !player.play) {
    write(`INSERT INTO monument_receipts (play_id, account_id, closed_at, summary)
      SELECT ?, ?, ?, ? WHERE ${guard}`, player.receipt.id, id, now, JSON.stringify(player.receipt));
  }
  for (const message of edit.notices) {
    write(`INSERT INTO monument_messages (sent_at, message) SELECT ?, ? WHERE ${guard}`, now, message);
  }
  if (edit.chat) write(`INSERT INTO monument_messages (sender, sent_at, message)
    SELECT ?, ?, ? WHERE ${guard}`, id, now, edit.chat);
  if (edit.remove) write(`DELETE FROM monument_messages WHERE id = ? AND sender IS NOT NULL AND ${guard}`, edit.remove);
  if (edit.report) write(`INSERT OR IGNORE INTO monument_reports (message_id, reporter)
    SELECT id, ? FROM monument_messages WHERE id = ? AND sender IS NOT NULL AND ${guard}`, id, edit.report);
  const [result] = await db.batch(statements);
  return result.meta.changes === 1;
}

function apply(world: World, player: Player, user: Session, data: Record<string, unknown>, now: number, edit: Edit) {
  if (data.action === "join") {
    join(player, now);
    advance(world, player, now, edit);
    return;
  }
  if (!player.play || player.play.summary.id !== data.play) {
    if (data.action === "end" && player.receipt?.id === data.play) return;
    return "This session ended. Enter the square again.";
  }
  advance(world, player, now, edit);
  if (data.action === "chat") {
    const text = typeof data.text === "string" ? data.text.trim() : "";
    if (!text || text.length > 160 || /[\x00-\x1f\x7f]/.test(text)) return "Enter 1 to 160 characters on one line.";
    if (now - player.lastChat < 1500) return "Wait a moment before posting again.";
    player.lastChat = now;
    edit.chat = text;
    return;
  }
  if (data.action === "remove" || data.action === "report") {
    if (typeof data.id !== "number" || !Number.isSafeInteger(data.id) || data.id < 1) return "Choose a message.";
    if (data.action === "remove" && user.role !== "administrator") return "Only administrators can remove messages.";
    edit[data.action] = data.id;
    return;
  }
  return command(world, player, data, now, edit);
}

function restore(row: Row, now: number) {
  const world: World = row.world ? JSON.parse(row.world) : newWorld();
  // Geometry belongs to the map version. Keep all existing cells and stock.
  const layout = newWorld();
  world.outer ??= layout.outer;
  world.sites.forEach((site, i) => {
    const { x, y, w, h } = layout.sites[i];
    Object.assign(site, { x, y, w, h });
    extendTower(site);
  });
  const player: Player = row.player ? JSON.parse(row.player) : newPlayer();
  // A pre-expansion route uses obsolete coordinates. Return its cargo once.
  if (player.play && player.play.trail[0][1] === 1100) {
    player.play.phase = null;
    command(world, player, { action: "stop" }, now);
    player.play.trail = road(11520, avenue + 16);
  }
  return { world, player };
}

const attempts = 5;
export async function playGame(db: D1Database, user: Session, data: Record<string, unknown>): Promise<Snapshot | null> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const row = await load(db, user.userId);
    const now = Date.now();
    const { world, player } = restore(row, now);
    const edit: Edit = { events: [], notices: [] };
    if (row.seen !== null && now - row.seen >= lease) {
      // Expired tabs cannot claim work beyond their last confirmed presence.
      close(world, player, row.seen);
      await save(db, user.userId, row, world, player, edit, now, user);
      continue;
    }
    const error = apply(world, player, user, data, now, edit);
    const active = player.play && (data.action === "join" || player.play.summary.id === data.play);
    const heartbeat = active && (row.seen === null || now - row.seen >= 10_000);
    const changed = heartbeat || edit.chat || edit.report || edit.remove || JSON.stringify(player) !== row.player;
    if (changed && !await save(db, user.userId, row, world, player, edit, now, user)) continue;
    return { world, player, now, name: alias(user.displayName, player.tag), error, deposits: edit.deposits, ...await social(db, user, now) };
  }
  return null;
}

export async function closeGame(db: D1Database, id: string, staleOnly = false) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const row = await load(db, id);
    const now = Date.now();
    if (!row.player || row.seen === null || (staleOnly && now - row.seen < lease)) return;
    const { world, player } = restore(row, now);
    const changes: Changes = { events: [], notices: [] };
    const ended = now - row.seen >= lease ? row.seen : now;
    advance(world, player, ended, changes);
    close(world, player, ended);
    if (await save(db, id, row, world, player, changes, now)) return;
  }
}

export async function sweepSquare(db: D1Database) {
  const now = Date.now();
  await db.prepare("DELETE FROM monument_messages WHERE sent_at <= ?").bind(now - day).run();
  const expired = await db.prepare(`
    SELECT account_id FROM monument_builders WHERE seen_at <= ? ORDER BY seen_at LIMIT 8
  `).bind(now - lease).all<{ account_id: string }>();
  for (const { account_id } of expired.results) await closeGame(db, account_id, true);
}
