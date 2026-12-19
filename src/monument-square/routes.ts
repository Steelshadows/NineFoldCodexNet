import { side, speed, pixelsPerMetre, mapWidth, type Skills, type Building, type Cell } from "./model";

export type Point = [number, number];
export type Trail = Point[];
export const avenue = 8608;
type Station = [string, number, number];
const mill: Station = ["Sawmill", 10700, 8928];
const smelter: Station = ["Smelter", 12020, 8818];
export const stations = {
  hubBin: ["Central depot", 12416, 8880],
  clayBin: ["Clay storage", 11520, 1990], oreBin: ["Ore storage", 20736, 2246],
  sandBin: ["Sand storage", 20992, 11482], logBin: ["Forest storage", 960, 1894],
  wood: ["Cedar grove", 960, 1744], clay: ["Clay pit", 11520, 1840], ore: ["Ore mine", 20736, 2096],
  sand: ["Sand bank", 20992, 11632], S: ["Kiln", 11180, 8818], C: ["Chisel bench", 11350, 8818],
  M: ["Drying racks", 11790, 8818], B: smelter, G: smelter, depot: ["Block depot", 11570, 8818],
  P: mill, T: mill, woodBin: ["Wood depot", 10490, 8928], PBin: ["Plank depot", 10860, 8928],
  TBin: ["Stick depot", 11010, 8928], pyramid: ["Pyramid", 6272, 8336], tower: ["Skyscraper", 13376, 8320],
} satisfies Record<string, Station>;
export type Stop = keyof typeof stations;
export const outerStops = { wood: "logBin", clay: "clayBin", ore: "oreBin", sand: "sandBin" } as const;

export function loadingBay(stop: Stop): Point {
  const [, x, y] = stations[stop];
  const dx = stop === "oreBin" || stop === "sandBin" ? -144 : 144;
  return [x + dx, y + (y < avenue ? -72 : 72)];
}

// Eight compass points in the unprojected ground plane, clockwise from east.
export function heading([x,y]: Point, [u,v]: Point) {
  return (Math.round(Math.atan2(2*(v-y), u-x) * 4 / Math.PI) + 8) % 8;
}

export function tile(b: Building, i: number, j: number): Point {
  return [b.x + (i - j) * b.w, b.y - b.z * b.h + (i + j - side(b) + 1) * b.w / 2];
}

export function landing(b: Building, z: number): Point {
  return [b.x, b.y + side(b, z) * b.w / 2 - z * b.h + 5];
}

// Every destination is rooted on the avenue. Reversing the trail is always
// safe, including when a player stops halfway across a roof or on a scaffold.
export function destination(stop: Stop, b?: Building, cell?: Cell): Trail {
  const [, x, y] = stations[stop];
  const trail: Trail = [[x, avenue], [x, y]];
  if (stop === "hubBin" || Object.values(outerStops).some(k => k === stop)) trail.push(loadingBay(stop));
  if (b && stop === b.key) {
    trail.push(landing(b, b.access));
    if (cell) {
      const last = side(b) - 1;
      trail.push(tile(b, last, last), tile(b, cell.i, last), tile(b, cell.i, cell.j));
    }
  }
  return trail;
}

export const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
export function road(x: number, y: number): Trail {
  const nearest = Object.values(stations)
    .filter(([, , v]) => (y - avenue) * (v - avenue) > 0)
    .sort((a, b) => Math.abs(a[1] - x) - Math.abs(b[1] - x))[0];
  if (nearest && Math.abs(y - avenue) > 50) {
    x = nearest[1];
    y = clamp(y, Math.min(avenue, nearest[2]), Math.max(avenue, nearest[2]));
  } else {
    x = clamp(x, 320, mapWidth - 320);
    y = clamp(y, avenue - 50, avenue + 50);
  }
  return [[x, avenue], [x, y]];
}

const distance = ([x, y]: Point, [u, v]: Point) => Math.hypot(u - x, 2 * (v - y));
export function journey(from: Trail, to: Trail, skills: Skills = {}) {
  let shared = 0;
  while (from[shared] && to[shared] && !distance(from[shared], to[shared])) shared++;
  // Two stops on the same road can be reached directly. A builder halfway
  // to a mine shouldn't walk back to the avenue when continuing up the road.
  if (shared === 5 && from.length === 6 && to.length === 6) {
    const length = distance(from[5], to[5]);
    return { points: [from[5], to[5]], lengths: [length], length, shared, direct: false,
      duration: Math.ceil(1000 * length / (pixelsPerMetre * speed(skills))) };
  }
  const direct = shared === 1 && from.length === 2 && to.length >= 2 &&
    (from[1][1] - avenue) * (to[1][1] - avenue) > 0;
  const points = direct ? [from[1], ...to.slice(1)]
    : [...from.slice(shared).reverse(), ...to.slice(Math.max(0, shared - 1))];
  const lengths = points.slice(1).map((p, i) => distance(p, points[i]));
  const length = lengths.reduce((n, d) => n + d, 0);
  return { points, lengths, length, shared, direct, duration: Math.ceil(1000 * length / (pixelsPerMetre * speed(skills))) };
}

export function along(from: Trail, to: Trail, fraction: number) {
  const { points, lengths, length, shared, direct } = journey(from, to);
  let left = length * clamp(fraction, 0, 1);
  if (fraction < 1) for (const [i, n] of lengths.entries()) {
    if (left < n) {
      const point = points[i].map((v, j) => v + (points[i + 1][j] - v) * left / n) as Point;
      const back = from.length - shared;
      const prefix = direct ? to.slice(0, i + 1) : i < back ? from.slice(0, from.length - i - 1)
        : to.slice(0, i - from.length + Math.max(1, 2 * shared));
      return { trail: [...prefix, point], remaining: [point, ...points.slice(i + 1)] };
    }
    left -= n;
  }
  return { trail: to, remaining: [] };
}
