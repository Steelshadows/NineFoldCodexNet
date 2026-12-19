import {
  type Action, type Item, type Order, type Skills, type World, actions, capacity, fill, modes,
  names, parseOrder, recipes, siteNames, skillFor, tick,
} from "./model";
import { along, journey, road, type Trail } from "./routes";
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
}
export interface Changes {
  events: RecordEntry[];
  notices: string[];
}

export function newPlayer(): Player {
  return { tag: crypto.randomUUID(), total: 0, skills: {}, play: null, receipt: null, lastChat: 0 };
}

export function join(p: Player, now: number) {
  p.play ??= {
    summary: { id: crypto.randomUUID(), started: now, score: 0, runs: 0, placed: 0, travel: 0, jobs: {} },
    order: null, plan: null, phase: null, paused: null, carry: null, sequence: 0, trail: road(1580, 1120),
  };
}

function returnItem(world: World, play: Play) {
  if (play.carry) world.stock[play.carry]++;
  play.carry = null;
}

function interrupt(play: Play, now: number) {
  const { phase } = play;
  if (phase?.to) {
    const elapsed = Math.min(phase.duration, Math.max(0, (play.paused ?? now) - phase.start));
    play.trail = along(play.trail, phase.to, elapsed / phase.duration).trail;
    play.summary.travel += elapsed;
  }
  play.phase = null;
}

function stop(world: World, play: Play, now: number) {
  interrupt(play, now);
  returnItem(world, play);
  play.paused = play.order = play.plan = null;
}

export function close(world: World, p: Player, now: number) {
  if (!p.play) return;
  stop(world, p.play, now);
  p.receipt = p.play.summary;
  p.total += p.receipt.score;
  p.play = null;
}

// Never overwrite a carried unit when a race is lost. Replan on the next
// tick from the actual arrival point and do not award an unsuccessful step.
function retry(world: World, play: Play, at: number, wait: string) {
  returnItem(world, play);
  play.plan = { wait, index: 0, steps: [] };
  play.phase = { start: at, duration: tick };
}

function prepare(world: World, p: Player, at: number) {
  const play = p.play!;
  const order = play.order!;
  const b = world.sites[order.site];
  if (b && b.z === b.levels) return stop(world, play, at);
  const plan = play.plan ??= planOrder(world, order);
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
  if (!world.stock[item]) return retry(world, play, at, "Stock taken · checking again");
  world.stock[item]--;
  play.carry = item;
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
  const held = play.carry;
  const cell = plan.target;
  const skill = skillFor(action);
  const lost = () => retry(world, play, at, "Another builder finished first · retrying");

  if (action === "place") {
    if (!cell || held !== cell.m || !fill(b, cell)) return lost();
    summary.placed++;
    play.carry = null;
    if (b.z !== cell.z) changes.notices.push(siteNames[order.site] + " · " +
      (order.site ? "floor " : "tier ") + b.z + " complete!");
  } else if (action === "post" || action === "deck") {
    if (!cell || cell.z !== b.z || b.access >= b.z || b.post !== (action === "deck") || held !== plan.support) return lost();
    play.carry = null;
    b.post = !b.post;
    if (!b.post) {
      b.access++;
      changes.notices.push("Scaffold ready at the " + siteNames[order.site].toLowerCase() + "!");
    }
  } else if (action === "store") {
    if (!held || held !== order.material) throw Error("Invalid delivery");
    returnItem(world, play);
  } else if (action === "pickup") {
    throw Error("Unexpected pickup");
  } else if (order.mode === "step") {
    if (world.stock[action] >= capacity || (input && !world.stock[input])) return lost();
    if (input) world.stock[input]--;
    world.stock[action]++;
  } else {
    if (held !== (recipes[action].at(-2) ?? null)) throw Error("Invalid input");
    play.carry = action;
    if (last) returnItem(world, play);
  }

  const description = plan.support ? "Scaffold" : modes[order.mode] + " · " +
    (order.mode === "step" ? actions[action] : names[cell?.m ?? order.material as Item]);
  const job = siteNames[order.site] + " · " + description;
  const counts = summary.jobs[job] ??= { runs: 0, steps: 0, attempts: 0 };
  // A stopped chain keeps its own iteration in the log. The two halves of
  // a scaffold refer to the same rise even when different builders fit them.
  const iteration = plan.iteration ??= plan.support ? cell!.z : ++counts.attempts;
  const finished = last && action !== "post";
  if (skill) {
    p.skills[skill] = (p.skills[skill] ?? 0) + 1;
    summary.score++;
    counts.steps++;
  }
  changes.events.push({
    session: summary.id, seq: ++play.sequence, time: at, job, iteration, action, finished,
    site: order.site, mode: plan.support ? "scaffold" : order.mode,
    input: input ?? held, output: action === "store" ? held : Object.hasOwn(names, action) ? action as Item : null,
    cell: cell && [cell.z, cell.i, cell.j], points: skill ? 1 : 0,
  });
  if (finished) {
    summary.runs++;
    counts.runs++;
  }
  if (last) play.plan = null;
  else plan.index++;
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
      play.trail = phase.to;
      play.summary.travel += phase.duration;
      play.phase = null;
      if (play.order) prepare(world, p, at);
    } else if (play.plan?.wait) {
      play.plan = null;
      prepare(world, p, at);
    } else complete(world, p, at, changes);
  }
}

export function command(world: World, p: Player, data: Record<string, unknown>, now: number): string | undefined {
  const play = p.play;
  if (!play) return "Enter the square first.";
  switch (data.action) {
    case "start": {
      const order = parseOrder(data);
      if (!order) return "Choose a valid job and material.";
      if (play.order) return "Stop your current job first.";
      interrupt(play, now);
      play.order = order;
      prepare(world, p, now);
      break;
    }
    case "move": {
      if (play.order) return "Stop your job to roam.";
      const { x, y } = data;
      if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return "Invalid destination.";
      interrupt(play, now);
      const to = road(x, y);
      const { length } = journey(play.trail, to);
      if (length) play.phase = { start: now, duration: Math.ceil(length * tick / 360), to };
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
      stop(world, play, now);
      break;
    case "end":
      close(world, p, now);
      break;
    case "sync": break;
    default: return "Unknown game action.";
  }
}
