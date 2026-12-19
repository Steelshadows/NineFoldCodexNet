import { side, tick, type Building, type Cell } from "./model";

export type Point = [number, number];
export type Trail = Point[];
export const avenue = 1100;
type Station = [string, number, number];
const mill: Station = ["Sawmill", 760, 1420];
const smelter: Station = ["Smelter", 2080, 1310];
export const stations = {
  wood: ["Cedar grove", 440, 500], clay: ["Clay pit", 1580, 395], ore: ["Ore mine", 2680, 510],
  sand: ["Sand bank", 2740, 1510], S: ["Kiln", 1240, 1310], C: ["Chisel bench", 1410, 1310],
  M: ["Drying racks", 1850, 1310], B: smelter, G: smelter, depot: ["Block depot", 1630, 1310],
  P: mill, T: mill, woodBin: ["Wood depot", 550, 1420], PBin: ["Plank depot", 920, 1420],
  TBin: ["Stick depot", 1070, 1420], pyramid: ["Pyramid", 1280, 974], tower: ["Skyscraper", 1915, 947],
} satisfies Record<string, Station>;
export type Stop = keyof typeof stations;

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
    x = clamp(x, 300, 2900);
    y = clamp(y, 1050, 1150);
  }
  return [[x, avenue], [x, y]];
}

const distance = ([x, y]: Point, [u, v]: Point) => Math.hypot(u - x, 2 * (v - y));
export function journey(from: Trail, to: Trail) {
  let shared = 0;
  while (from[shared] && to[shared] && !distance(from[shared], to[shared])) shared++;
  // Two stops on the same road can be reached directly. A builder halfway
  // to a mine shouldn't walk back to the avenue when continuing up the road.
  const direct = shared === 1 && from.length === 2 && to.length >= 2 &&
    (from[1][1] - avenue) * (to[1][1] - avenue) > 0;
  const points = direct ? [from[1], ...to.slice(1)]
    : [...from.slice(shared).reverse(), ...to.slice(Math.max(0, shared - 1))];
  const lengths = points.slice(1).map((p, i) => distance(p, points[i]));
  const length = lengths.reduce((n, d) => n + d, 0);
  return { points, lengths, length, shared, direct, duration: Math.ceil(length / 360) * tick };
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
