import {
  type Action, type Cell, type Item, type Order, type Piece, type Site, type Skills, type World,
  capacity, loadLimit, progress, recipes, names, skillFor, targetFor, tick,
} from "./model";
import { destination, journey, type Stop, type Trail } from "./routes";

export interface Step {
  action: Action;
  stop: Stop;
  input?: Item;
  pickup?: Item;
}
export interface Plan {
  steps: Step[];
  index: number;
  size?: number;
  unit?: number;
  target?: Cell;
  support?: "T" | "P";
  wait?: string;
}
export interface Phase {
  start: number;
  duration: number;
  to?: Trail;
}

const bins = { wood: "woodBin", T: "TBin", P: "PBin" } as const;

export function planOrder(world: World, order: Order, skills: Skills = {}): Plan {
  const { site, mode, material } = order;
  const { stock } = world;
  const b = world.sites[site];
  const steps: Step[] = [];
  const plan: Plan = { steps, index: 0 };
  const wait = (reason: string) => ({ ...plan, wait: reason });
  const add = (item: Item) => steps.push({ action: item, stop: item });
  const collect = (item: keyof typeof bins) => steps.push({ action: "pickup", stop: bins[item], pickup: item });
  if (b && b.z === b.levels) return wait("Monument complete");

  if (mode === "chain" || mode === "build") {
    const target = targetFor(b, material, mode === "build" ? stock : undefined);
    if (!target) {
      if (!targetFor(b, material)) return wait(b.beams ? "Beams needed first" : "No matching cell on this layer");
      return wait("Waiting for stock");
    }
    plan.target = target;

    if (b.access < b.z) {
      // Scaffold parts must be installed in order, one trip per part.
      plan.support = b.post ? "P" : "T";
      if (stock[plan.support]) collect(plan.support);
      else {
        if (plan.support === "T" && stock.P) collect("P");
        else {
          if (stock.wood) collect("wood");
          else add("wood");
          add("P");
        }
        if (plan.support === "T") add("T");
      }
      steps.push({ action: b.post ? "deck" : "post", stop: b.key });
    } else {
      // Count compatible cells without reserving any of them.
      const surface = { ...b, cursor: { ...b.cursor } };
      plan.size = 0;
      while (plan.size < loadLimit(skills)) {
        const cell = targetFor(surface, target.m);
        if (!cell) break;
        surface.cursor[target.m] = cell.k + 1;
        plan.size++;
      }
      if (mode === "build") plan.size = Math.min(plan.size, stock[target.m]);
      if (mode === "build") steps.push({ action: "pickup", stop: "depot", pickup: target.m });
      else recipes[target.m].forEach(add);
      steps.push({ action: "place", stop: b.key });
    }
    return plan;
  }

  if (material === "auto") return wait("Choose a material");
  if (stock[material] >= capacity) return wait("Storage full");
  const needed = b?.remaining[material as Piece];
  const extras = material === "S" ? Math.max(0, (b.remaining.C ?? 0) - stock.C) : 0;
  if (needed !== undefined && stock[material] >= needed + extras) return wait("Enough in storage");
  if (mode === "step") {
    const input = recipes[material].at(-2);
    if (input && !stock[input]) return wait("Need " + names[input].toLowerCase());
    steps.push({ action: material, stop: material, input });
  } else {
    plan.size = Math.min(loadLimit(skills), capacity - stock[material],
      needed === undefined ? Infinity : needed + extras - stock[material]);
    recipes[material].forEach(add);
    if (site === 2) steps.push({ action: "store", stop: bins[material as keyof typeof bins] });
  }
  return plan;
}

export function nextPhase(world: World, site: Site, plan: Plan, trail: Trail, skills: Skills, start: number): Phase {
  if (plan.wait) return { start, duration: tick };
  const { action, stop } = plan.steps[plan.index];
  const to = destination(stop, world.sites[site], action === "place" ? plan.target : undefined);
  const { duration } = journey(trail, to, skills);
  if (duration) return { start, duration, to };
  const skill = skillFor(action);
  return { start, duration: skill ? progress(skills, skill).duration : action === "store" ? tick : 0 };
}
