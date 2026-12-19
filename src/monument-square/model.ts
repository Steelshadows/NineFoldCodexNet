// Rules shared by the authoritative simulation and the work-order preview.
export const key = "monument-square";
export const path = "/modules/" + key;
export const api = path + "/play";
export const tick = 5_000;
export const capacity = 400;
export const names = {
  S: "Square block", C: "Chiseled block", B: "Metal beam", G: "Glass", M: "Small bricks",
  clay: "Clay", ore: "Ore", sand: "Sand", wood: "Wood", P: "Planks", T: "Sticks",
};
export type Item = keyof typeof names;
export const resources = ["clay", "ore", "sand", "wood"] as const;
export type Resource = typeof resources[number];
export const raw = (item: string): item is Resource => resources.some(r => r === item);
export type Piece = "S" | "C" | "B" | "G" | "M";
export const recipes: Record<Item, Item[]> = {
  S: ["clay", "S"], C: ["clay", "S", "C"], B: ["ore", "B"], G: ["sand", "G"], M: ["clay", "M"],
  clay: ["clay"], ore: ["ore"], sand: ["sand"], wood: ["wood"], P: ["wood", "P"], T: ["wood", "P", "T"],
};
export const actions = {
  S: "Harden clay", C: "Chisel block", B: "Smelt ore", G: "Smelt sand", M: "Dry clay",
  clay: "Gather clay", ore: "Mine ore", sand: "Gather sand", wood: "Chop wood",
  P: "Saw planks", T: "Cut sticks", post: "Fit stick", deck: "Lay plank", place: "Place block",
  unload: "Unload truck", pickup: "Collect stock", store: "Store timber",
};
export type Action = keyof typeof actions;
export type Skill = Item | "place" | "scaffold" | "speed" | "strength";
export type Skills = Partial<Record<Skill, number>>;
export const skillNames = Object.keys(names).concat("place", "scaffold", "speed", "strength") as Skill[];
export const skillLabel = (k: Skill) => k === "speed" ? "Speed" : k === "strength" ? "Strength" : k === "scaffold" ? "Scaffolding" : actions[k];

export function skillFor(action: Action): Skill | null {
  if (action === "unload" || action === "store" || action === "pickup") return null;
  if (action === "post" || action === "deck") return "scaffold";
  return action;
}

export const maxLevel = 99;
const workThresholds = Array.from({ length: maxLevel }, (_, n) => 5 * n * n);
const travelThresholds = Array.from({ length: maxLevel }, (_, n) => 500 * n + 80 * n * (n - 1));

// Scale the former maximum gain above the starting value across 98 promotions.
const bonus = (level: number, previousGain: number) => previousGain * 15 * (level - 1) / (maxLevel - 1);

export function progress(skills: Skills, skill: Skill) {
  const count = skills[skill] ?? 0;
  const thresholds = skill === "speed" || skill === "strength" ? travelThresholds : workThresholds;
  const nextIndex = thresholds.findIndex(n => n > count);
  const level = nextIndex < 0 ? maxLevel : nextIndex;
  // Work previously doubled in rate. Scale rate so durations always stay positive.
  return { count, level, next: thresholds[level] ?? null, duration: tick / (1 + bonus(level, 1)) };
}

export const loadLimit = (skills: Skills) => 1 + Math.round(bonus(progress(skills, "strength").level, 4));
export const speed = (skills: Skills) => 3 + bonus(progress(skills, "speed").level, 2);
export const halfTile = 32;
export const pixelsPerMetre = Math.SQRT2 * halfTile;
export const mapWidth = 22400, mapHeight = 12800;

export const truckLimit = (skills: Skills) => 4 * loadLimit(skills);
export const modes = { haul: "Haul to center", chain: "Make & place", stock: "Fill storage", build: "Build from storage", step: "Single step" };
export type Mode = keyof typeof modes;
export type Site = 0 | 1 | 2 | 3;
export const siteNames = ["Pyramid", "Skyscraper", "Timber", "Logistics"];
export interface Order { site: Site; mode: Mode; material: Item | "auto" }
export function options(site: Site, mode: Mode): Order["material"][] {
  if (site === 3) return mode === "haul" || mode === "step" ? [...resources] : [];
  if (mode === "haul") return [];
  if (site === 2) return mode === "step" || mode === "stock" ? ["wood", "P", "T"] : [];
  const pieces: Piece[] = site === 0 ? ["S", "C"] : ["B", "G", "M"];
  if (mode === "step") return site === 0 ? ["clay", ...pieces] : ["ore", "sand", "clay", ...pieces];
  return mode === "stock" ? pieces : ["auto", ...pieces];
}

export function parseOrder(data: Record<string, unknown>): Order | null {
  const { site, mode, material } = data;
  if (site !== 0 && site !== 1 && site !== 2 && site !== 3) return null;
  if (typeof mode !== "string" || !Object.hasOwn(modes, mode)) return null;
  const found = options(site, mode as Mode).find(m => m === material);
  return found ? { site, mode: mode as Mode, material: found } : null;
}

export interface Building {
  key: "pyramid" | "tower";
  x: number; y: number; w: number; h: number;
  base: number; levels: number; total: number;
  z: number; built: number; left: number; beams: number;
  access: number; post: boolean;
  remaining: Partial<Record<Piece, number>>;
  // All placements of a given material follow row-major order. One cursor per
  // material describes the whole active surface without copying 22,500 cells.
  cursor: Partial<Record<Piece, number>>;
}
export interface World { outer: Record<Resource, number>; sites: Building[]; stock: Record<Item, number> }

export const tower = { x: 13376, y: 7664, w: halfTile, h: 120, base: 35, levels: 48 };
const floorMaterials = { B: 245, M: 588, G: 392 };

// Extend a saved tower once, preserving partial floors and all installed access.
export function extendTower(site: Building) {
  if (site.key !== "tower" || site.levels >= tower.levels) return;
  const added = tower.levels - site.levels;
  if (site.z === site.levels) {
    // The former roof is now the foundation for the next floor.
    site.cursor = {};
    site.left = site.base ** 2;
    site.beams = floorMaterials.B;
  }
  for (const m of ["B", "M", "G"] as const) {
    site.remaining[m] = (site.remaining[m] ?? 0) + added * floorMaterials[m];
  }
  site.levels = tower.levels;
  site.total = site.base ** 2 * site.levels;
}

export function newWorld(): World {
  const initial = { z: 0, built: 0, access: 0, post: false };
  return {
    outer: { clay: 0, ore: 0, sand: 0, wood: 0 },
    stock: { S: 0, C: 0, B: 0, G: 0, M: 0, clay: 0, ore: 0, sand: 0, wood: 0, P: 0, T: 0 },
    sites: [
      { ...initial, key: "pyramid", x: 6272, y: 5840, w: halfTile, h: 40, base: 150, levels: 75,
        total: 573800, left: 22500, beams: 0, remaining: { S: 551300, C: 22500 }, cursor: {} },
      { ...initial, key: "tower", ...tower, total: tower.base ** 2 * tower.levels,
        left: tower.base ** 2, beams: floorMaterials.B, cursor: {},
        remaining: { B: floorMaterials.B * tower.levels, M: floorMaterials.M * tower.levels,
          G: floorMaterials.G * tower.levels } },
    ],
  };
}

export function side(b: Building, z = b.z) {
  return b.base - (b.key === "tower" ? 0 : z * 2);
}

export function kind(b: Building, i: number, j: number): Piece {
  if (b.key === "pyramid") return Math.min(i, j) === 0 || Math.max(i, j) === side(b) - 1 ? "C" : "S";
  const x = i % 5 - 2, y = j % 5 - 2;
  return Math.abs(x * y) === 4 || (!x && !y) ? "B" : Math.abs(x * y) === 2 ? "G" : "M";
}

export interface Cell { i: number; j: number; k: number; m: Piece; z: number }
export function targetFor(b: Building, material: Order["material"], stock?: World["stock"]): Cell | null {
  if (b.z >= b.levels) return null;
  const n = side(b);
  let target: Cell | null = null;
  for (const m of Object.keys(b.remaining) as Piece[]) {
    if ((material !== "auto" && m !== material) || (b.beams && m !== "B") || (stock && !stock[m])) continue;
    for (let k = b.cursor[m] ?? 0; k < n * n && (!target || k < target.k); k++) {
      const i = Math.floor(k / n), j = k % n;
      if (kind(b, i, j) === m) {
        target = { i, j, k, m, z: b.z };
        break;
      }
    }
  }
  return target;
}

// Recheck the target at arrival. Another builder may have filled it during the walk.
export function fill(b: Building, t: Cell) {
  if (b.z !== t.z || b.access < b.z || targetFor(b, t.m)?.k !== t.k) return false;
  b.cursor[t.m] = t.k + 1;
  b.remaining[t.m] = b.remaining[t.m]! - 1;
  b.left--; b.built++;
  if (t.m === "B") b.beams--;
  if (!b.left && ++b.z < b.levels) {
    b.cursor = {};
    b.left = side(b) ** 2;
    b.beams = b.key === "tower" ? floorMaterials.B : 0;
  }
  return true;
}
