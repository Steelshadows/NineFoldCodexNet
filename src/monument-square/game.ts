import {
  type Action, type Item, type Order, type Skills, type World, actions, capacity, fill, modes,
  names, raw, truckLimit, pixelsPerMetre, targetFor, parseOrder, recipes, siteNames, skillFor, tick,
} from "./model";
import { along, avenue, heading, journey, road, type Trail } from "./routes";
import { nextPhase, planOrder, type Phase, type Plan } from "./orders";

export const lease = 60_000;
export interface Summary {
  id: string;
  started: number;
  score: number;
  runs: number;
  placed: number;
  travel: number;
  jobs: Record<string, { runs: number; steps: number; attempts: number }>;
}
export interface Motion {
  trail: Trail;
  phase: Phase | null;
  paused: number | null;
  carry: Item | null;
  extras?: Item[];
  truck?: boolean;
  facing?: number;
}
export interface Play extends Motion {
  summary: Summary;
  order: Order | null;
  plan: (Plan & { iteration?: number }) | null;
  sequence: number;
}
export interface Player {
  tag: string;
  total: number;
  skills: Skills;
  play: Play | null;
  receipt: Summary | null;
  lastChat: number;
}
export interface RecordEntry {
  session: string;
  seq: number;
  time: number;
  job: string;
  mode: Order["mode"] | "scaffold";
  site: Order["site"];
  iteration: number;
  finished: boolean;
  action: Action;
  input: Item | null;
  output: Item | null;
  cell?: number[];
  points: number;
  quantity?: number;
}
export interface Changes {
  events: RecordEntry[];
  notices: string[];
  deposits?: { item: Item; quantity: number; depot: "Outer" | "Central" }[];
}

export function newPlayer(): Player {
  return { tag: crypto.randomUUID(), total: 0, skills: {}, play: null, receipt: null, lastChat: 0 };
}

export function join(p: Player, now: number) {
  p.play ??= {
    summary: { id: crypto.randomUUID(), started: now, score: 0, runs: 0, placed: 0, travel: 0, jobs: {} },
    order: null, plan: null, phase: null, paused: null, carry: null, sequence: 0, trail: road(11520, avenue + 16),
  };
}

export function load(play: Motion): Item[] {
  return play.carry ? [play.carry, ...(play.extras ?? [])] : [];
}

function setLoad(play: Play, items: Item[]) {
  play.carry = items[0] ?? null;
  play.extras = items.slice(1);
}

// A stop must empty the entire load even if another player filled a bin
// during transit. Production waits until stock falls below capacity again.
function depositCargo(world: World, play: Play, changes?: Changes) {
  const quantities = new Map<Item, number>();
  for (const item of load(play)) quantities.set(item, (quantities.get(item) ?? 0) + 1);
  for (const [item, quantity] of quantities) {
    const fromCenter = !play.truck && play.plan?.steps[0]?.pickup === item;
    const outer = raw(item) && !fromCenter;
    if (outer) world.outer[item] += quantity;
    else world.stock[item] += quantity;
    if (changes) (changes.deposits ??= []).push({ item, quantity, depot: outer ? "Outer" : "Central" });
  }
  setLoad(play, []);
}

function travel(p: Player, play: Play, to: Trail, elapsed: number, duration: number) {
  const skill = play.carry ? "strength" : "speed";
  const metres = journey(play.trail, to).length / pixelsPerMetre * elapsed / duration;
  if (play.order?.mode !== "haul" && metres > 0) p.skills[skill] = (p.skills[skill] ?? 0) + metres;
  play.summary.travel += elapsed;
}

function interrupt(p: Player, now: number) {
  const play = p.play!;
  const { phase } = play;
  if (phase?.to) {
    const elapsed = Math.min(phase.duration, Math.max(0, (play.paused ?? now) - phase.start));
    travel(p, play, phase.to, elapsed, phase.duration);
    play.trail = along(play.trail, phase.to, elapsed / phase.duration).trail;
  }
  play.phase = null;
}

function stop(world: World, p: Player, now: number, changes?: Changes) {
  const play = p.play!;
  interrupt(p, now);
  depositCargo(world, play, changes);
  play.truck = false;
  play.paused = play.order = play.plan = null;
}

export function close(world: World, p: Player, now: number) {
  if (!p.play) return;
  stop(world, p, now);
  p.receipt = p.play.summary;
  p.total += p.receipt.score;
  p.play = null;
}

// Never overwrite a carried unit when a race is lost. Replan on the next
// tick from the actual arrival point and do not award an unsuccessful step.
function retry(world: World, play: Play, at: number, wait: string) {
  depositCargo(world, play);
  play.plan = { wait, index: 0, steps: [] };
  play.phase = { start: at, duration: tick };
}

function prepare(world: World, p: Player, at: number) {
  const play = p.play!;
  const order = play.order!;
  const b = world.sites[order.site];
  if (b && b.z === b.levels) return stop(world, p, at);
  const plan = play.plan ??= planOrder(world, order, p.skills);
  // Someone may have finished the layer or fitted this scaffold part while
  // we were in transit. Never project an old cell onto a new, unreachable roof.
  if (plan.target && (plan.target.z !== b.z ||
    (plan.support && (b.access >= b.z || b.post !== (plan.support === "P"))))) {
    return retry(world, play, at, "Route changed · checking access again");
  }
  play.phase = nextPhase(world, order.site, plan, play.trail, p.skills, at);
  if (play.phase.duration > 0) return;
  // Collecting a piece happens on arrival at its depot.
  const item = plan.steps[plan.index].pickup;
  if (!item || play.carry) throw Error("Invalid pickup");
  if (plan.truck && raw(item)) {
    const quantity = Math.min(truckLimit(p.skills), world.outer[item], capacity - world.stock[item]);
    if (quantity <= 0) return retry(world, play, at, "Stock changed · retrying");
    world.outer[item] -= quantity;
    setLoad(play, Array(quantity).fill(item));
    plan.index++;
    return prepare(world, p, at);
  }
  if (!world.stock[item]) return retry(world, play, at, "Stock taken · checking again");
  plan.size = Math.min(plan.size ?? 1, world.stock[item]);
  world.stock[item] -= plan.size;
  setLoad(play, Array(plan.size).fill(item));
  plan.index++;
  prepare(world, p, at);
}

function complete(world: World, p: Player, at: number, changes: Changes) {
  const play = p.play!;
  const { summary } = play;
  const order = play.order!;
  const plan = play.plan!;
  const { action, input } = plan.steps[plan.index];
  const b = world.sites[order.site];
  const last = plan.index === plan.steps.length - 1;
  const size = plan.size ?? 1, unit = plan.unit ?? 0;
  const items = load(play);
  const held = items[last ? 0 : unit] ?? null;
  const cell = plan.target;
  const skill = skillFor(action);
  const lost = () => retry(world, play, at, "Another builder finished first · retrying");

  let quantity: number | undefined;
  if (action === "unload") {
    if (!held || !raw(held) || held !== order.material) throw Error("Invalid freight");
    quantity = Math.min(items.length, capacity - world.stock[held]);
    if (quantity <= 0) return retry(world, play, at, "Central storage full");
    world.stock[held] += quantity;
    // Return any excess to the source if another truck arrived first.
    setLoad(play, items.slice(quantity));
    depositCargo(world, play);
  } else if (action === "place") {
    if (!cell || held !== cell.m || !fill(b, cell)) return lost();
    summary.placed++;
    setLoad(play, items.slice(1));
    if (b.z !== cell.z) changes.notices.push(siteNames[order.site] + " · " +
      (order.site ? "floor " : "tier ") + b.z + " complete!");
  } else if (action === "post" || action === "deck") {
    if (!cell || cell.z !== b.z || b.access >= b.z || b.post !== (action === "deck") || held !== plan.support) return lost();
    setLoad(play, items.slice(1));
    b.post = !b.post;
    if (!b.post) {
      b.access++;
      changes.notices.push("Scaffold ready at the " + siteNames[order.site].toLowerCase() + "!");
    }
  } else if (action === "store") {
    if (!held || held !== order.material) throw Error("Invalid delivery");
    world.stock[held]++;
    setLoad(play, items.slice(1));
  } else if (action === "pickup") {
    throw Error("Unexpected pickup");
  } else if (order.mode === "step") {
    if (raw(action)) {
      if (world.outer[action] >= capacity) return lost();
      world.outer[action]++;
    } else {
      if (world.stock[action] >= capacity || (input && !world.stock[input])) return lost();
      if (input) world.stock[input]--;
      world.stock[action]++;
    }
  } else {
    if (held !== (recipes[action].at(-2) ?? null)) throw Error("Invalid input");
    if (last) {
      world.stock[action]++;
      setLoad(play, items.slice(1));
    } else {
      items[unit] = action;
      setLoad(play, items);
    }
  }

  const description = plan.support ? "Scaffold" : modes[order.mode] + " · " +
    (order.mode === "step" ? actions[action] : names[cell?.m ?? order.material as Item]);
  const job = siteNames[order.site] + " · " + description;
  const counts = summary.jobs[job] ??= { runs: 0, steps: 0, attempts: 0 };
  // A stopped chain keeps its own iteration in the log. The two halves of
  // a scaffold refer to the same rise even when different builders fit them.
  if (plan.iteration === undefined) {
    plan.iteration = plan.support ? cell!.z : counts.attempts + 1;
    counts.attempts += size;
  }
  const iteration = plan.iteration + unit;
  const finished = last && action !== "post";
  if (skill) {
    p.skills[skill] = (p.skills[skill] ?? 0) + 1;
  }
  const credit = !!skill || action === "unload";
  if (credit) {
    summary.score++;
    counts.steps++;
  }
  changes.events.push({
    session: summary.id, seq: ++play.sequence, time: at, job, iteration, action, finished,
    site: order.site, mode: plan.support ? "scaffold" : order.mode,
    input: input ?? held, quantity, output: action === "store" || action === "unload" ? held : Object.hasOwn(names, action) ? action as Item : null,
    cell: cell && [cell.z, cell.i, cell.j], points: credit ? 1 : 0,
  });
  if (finished) {
    summary.runs++;
    counts.runs++;
  }
  if (unit + 1 < size) {
    plan.unit = unit + 1;
    if (action === "place") {
      const next = targetFor(b, cell!.m);
      if (!next || next.z !== cell!.z) return retry(world, play, at, "Layer changed · checking access");
      plan.target = next;
    }
  } else if (last) play.plan = null;
  else {
    plan.index++;
    plan.unit = 0;
  }
  prepare(world, p, at);
}

// Only the server calls advance. Work is settled using the original deadline,
// so the browser's refresh interval does not change the rate of production.
export function advance(world: World, p: Player, now: number, changes: Changes) {
  const play = p.play;
  if (!play || play.paused !== null) return;
  while (play.phase && play.phase.start + play.phase.duration <= now) {
    const phase: Phase = play.phase;
    const at = phase.start + phase.duration;
    if (phase.to) {
      travel(p, play, phase.to, phase.duration, phase.duration);
      if (play.order?.mode === "haul") {
        const points = journey(play.trail, phase.to).points;
        play.facing = heading(points.at(-2)!, points.at(-1)!);
      }
      play.trail = phase.to;
      play.phase = null;
      if (play.order) prepare(world, p, at);
    } else if (play.plan?.wait) {
      play.plan = null;
      prepare(world, p, at);
    } else complete(world, p, at, changes);
  }
}

export function command(world: World, p: Player, data: Record<string, unknown>, now: number, changes?: Changes): string | undefined {
  const play = p.play;
  if (!play) return "Enter the square first.";
  switch (data.action) {
    case "start": {
      const order = parseOrder(data);
      if (!order) return "Choose a valid job and material.";
      if (play.order) return "Stop your current job first.";
      interrupt(p, now);
      play.order = order;
      play.truck = order.mode === "haul";
      prepare(world, p, now);
      break;
    }
    case "move": {
      if (play.order) return "Stop your job to roam.";
      const { x, y } = data;
      if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return "Invalid destination.";
      interrupt(p, now);
      const to = road(x, y);
      const { length, duration } = journey(play.trail, to, p.skills);
      if (length) play.phase = { start: now, duration, to };
      break;
    }
    case "pause":
      if (play.order) play.paused ??= now;
      break;
    case "resume":
      if (play.paused !== null && play.phase) {
        play.phase.start += now - play.paused;
        play.paused = null;
      }
      break;
    case "stop":
      stop(world, p, now, changes);
      break;
    case "end":
      close(world, p, now);
      break;
    case "sync": break;
    default: return "Unknown game action.";
  }
}
