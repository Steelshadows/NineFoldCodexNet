import { test } from "node:test";
import assert from "node:assert/strict";
import { advance, close, command, join, newPlayer, type Changes } from "../src/monument-square/game";
import { capacity, fill, newWorld, parseOrder, progress, side, targetFor, tick, type Order } from "../src/monument-square/model";
import { along, destination, journey, road } from "../src/monument-square/routes";

// Use the simulation's own deadlines. A full chain can take several minutes
// in the browser, but the server's behavior is deterministic for a given time.
function builder(world = newWorld()) {
  const player = newPlayer();
  const changes: Changes = { events: [], notices: [] };
  let now = 100;
  join(player, now);
  const act = (action: string, fields = {}) => command(world, player, { action, ...fields }, now);
  const start = (site: Order["site"], mode: Order["mode"], material: Order["material"]) =>
    assert.equal(act("start", { site, mode, material }), undefined);
  const step = () => {
    const phase = player.play?.phase;
    assert.ok(phase);
    now = phase.start + phase.duration;
    advance(world, player, now, changes);
  };
  const until = (condition: () => boolean) => {
    for (let i = 0; i < 80 && !condition(); i++) step();
    assert.ok(condition(), "expected progress within 80 phases");
  };
  return { world, player, changes, act, start, step, until, time: () => now };
}

test("practice is per skill and saturates at twice the initial speed", () => {
  for (const [level, count] of [0, 5, 20, 50, 100, 200].entries()) {
    const skill = progress({ clay: count }, "clay");
    assert.equal(skill.duration, 5000 - 500 * level);
    assert.equal(skill.level, level + 1);
    if (count) assert.equal(progress({ clay: count - 1 }, "clay").next, count);
  }
  assert.deepEqual(progress({ clay: 9999 }, "clay"), { count: 9999, level: 6, next: null, duration: 2500 });
  assert.equal(progress({ clay: 9999 }, "S").duration, 5000);
});

test("late and duplicate syncs preserve deadlines, skill gains and a single posted score", () => {
  const { world, player, changes, start, step, time } = builder();
  start(0, "step", "clay");
  assert.equal(player.play!.phase!.duration, 5 * tick);
  step();
  assert.equal(changes.events.length, 0);
  const now = time() + 5 * tick;
  advance(world, player, now, changes);
  advance(world, player, now, changes);
  assert.deepEqual(changes.events.map(e => e.iteration), [1, 2, 3, 4, 5]);
  assert.equal(player.play!.phase!.duration, 4500);
  assert.equal(player.total, 0);
  assert.equal(world.stock.clay, 5);
  close(world, player, now);
  close(world, player, now);
  assert.equal(player.total, 5);
  assert.equal(player.receipt!.runs, 5);
  join(player, now);
  assert.deepEqual(player.skills, { clay: 5 });
  assert.equal(player.play!.summary.score, 0);
  assert.deepEqual(builder(world).player.skills, {});
});

test("a job owns movement, an interrupted walk reverses safely and a load returns once", () => {
  const { world, player, changes, start, act, step, time } = builder();
  const from = road(1580, 1120);
  const to = destination("clay");
  const halfway = along(from, to, 0.5).trail;
  assert.equal(journey(halfway, from).length, journey(from, to).length / 2);
  start(0, "chain", "auto");
  assert.ok(act("move", { x: 400, y: 440 }));
  assert.ok(act("start", { site: 2, mode: "stock", material: "P" }));
  step();
  step();
  assert.equal(player.play!.carry, "clay");
  act("pause");
  advance(world, player, time() + 90_000, changes);
  assert.equal(changes.events.length, 1);
  assert.ok(act("move", { x: 400, y: 440 }));
  command(world, player, { action: "resume" }, time() + 90_000);
  assert.equal(player.play!.phase!.start, time() + 90_000);
  step();
  act("stop");
  act("stop");
  assert.equal(world.stock.clay, 1);
  assert.equal(player.play!.carry, null);
  assert.equal(act("move", { x: 400, y: 440 }), undefined);
});

test("chain processing replaces the single carried piece and places the matching cell", () => {
  for (const [material, expected] of [["C", ["clay", "S", "C", "place"]], ["S", ["clay", "S", "place"]],
    ["B", ["ore", "B", "place"]]] as const) {
    const { world, player, changes, start, until } = builder();
    const site = material === "B" ? 1 : 0;
    start(site, "chain", material);
    until(() => player.play!.summary.placed === 1);
    assert.deepEqual(changes.events.map(e => e.action), expected);
    assert.deepEqual(changes.events.map(e => e.input), [null, ...expected.slice(0, -1)]);
    assert.equal(player.play!.carry, null);
    assert.equal(player.play!.summary.runs, 1);
    assert.equal(world.sites[site].built, 1);
    assert.equal(player.skills.place, 1);
    assert.ok(changes.events.every(e => e.iteration === 1));
  }
});

test("all recipes can supply shared storage, including depositor walks for timber", () => {
  for (const [site, material, actions] of [
    [0, "S", ["clay", "S"]], [0, "C", ["clay", "S", "C"]], [1, "G", ["sand", "G"]],
    [1, "M", ["clay", "M"]], [1, "B", ["ore", "B"]], [2, "wood", ["wood", "store"]],
    [2, "P", ["wood", "P", "store"]], [2, "T", ["wood", "P", "T", "store"]],
  ] as const) {
    const { world, player, changes, start, until } = builder();
    start(site, "stock", material);
    until(() => world.stock[material] === 1);
    assert.deepEqual(changes.events.map(e => e.action), actions);
    assert.equal(player.play!.summary.score, actions.length - Number(site === 2));
    assert.equal(player.play!.summary.runs, 1);
    assert.equal(player.play!.carry, null);
  }
});

test("station work waits for stock and space, consuming one input per completed conversion", () => {
  const { world, player, changes, start, step, until } = builder();
  world.stock.S = capacity - 1;
  start(0, "step", "S");
  step();
  assert.equal(changes.events.length, 0);
  world.stock.clay = 2;
  until(() => world.stock.S === capacity);
  step();
  assert.equal(world.stock.clay, 1);
  assert.equal(player.play!.plan!.wait, "Storage full");
  assert.equal(player.play!.summary.score, 1);
});

test("two builders at the last beam cannot double-spend it or take credit twice", () => {
  const world = newWorld();
  world.stock.B = 1;
  const a = builder(world), b = builder(world);
  a.start(1, "build", "auto");
  b.start(1, "build", "auto");
  a.step();
  b.step();
  assert.equal(a.player.play!.carry, "B");
  assert.equal(b.player.play!.carry, null);
  assert.equal(world.stock.B, 0);
  a.until(() => world.sites[1].built === 1);
  assert.equal(a.player.skills.place, 1);
  assert.equal(b.changes.events.length, 0);
});

test("a second arrival at the same cell returns its unit without placement credit", () => {
  const world = newWorld();
  world.stock.C = 2;
  const a = builder(world), b = builder(world);
  a.start(0, "build", "C");
  b.start(0, "build", "C");
  for (let i = 0; i < 3; i++) { a.step(); b.step(); }
  assert.equal(world.sites[0].built, 1);
  assert.equal(world.stock.C, 1);
  assert.equal(a.player.play!.summary.placed, 1);
  assert.deepEqual(b.player.skills, {});
  assert.equal(b.player.play!.carry, null);
});

test("a layer finished during travel never sends the next builder onto an inaccessible roof", () => {
  const world = newWorld();
  const tower = world.sites[1];
  while (tower.left > 1) assert.ok(fill(tower, targetFor(tower, "auto")!));
  const material = targetFor(tower, "auto")!.m;
  world.stock[material] = 2;
  const a = builder(world), b = builder(world);
  a.start(1, "build", "auto");
  b.start(1, "build", "auto");
  a.step();
  b.step();
  assert.equal(b.player.play!.carry, material);
  a.until(() => tower.z === 1);
  b.step();
  assert.equal(tower.access, 0);
  assert.equal(b.player.play!.phase!.to, undefined);
  assert.equal(b.player.play!.carry, null);
  assert.equal(world.stock[material], 1);
  assert.equal(b.changes.events.length, 0);
});

test("two builders cannot spend two sticks on the same scaffold support", () => {
  const world = newWorld();
  const tower = world.sites[1];
  while (!tower.z) assert.ok(fill(tower, targetFor(tower, "auto")!));
  world.stock.T = 2;
  world.stock.P = 1;
  const a = builder(world), b = builder(world);
  a.start(1, "chain", "B");
  b.start(1, "chain", "B");
  a.step();
  b.step();
  assert.equal(world.stock.T, 0);
  a.until(() => tower.post);
  a.act("stop");
  b.until(() => tower.access === 1);
  assert.equal(world.stock.T, 1);
  assert.equal(world.stock.P, 0);
  assert.deepEqual(a.changes.events.map(e => e.action), ["post"]);
  assert.deepEqual(b.changes.events.map(e => e.action), ["deck"]);
  assert.equal(a.player.skills.scaffold, 1);
  assert.equal(b.player.skills.scaffold, 1);
});

test("builders assemble a shared stick then plank before climbing, with or without timber stock", () => {
  for (const stocked of [true, false]) {
    const { world, player, changes, start, until } = builder();
    const tower = world.sites[1];
    while (!tower.z) assert.ok(fill(tower, targetFor(tower, "auto")!));
    assert.equal(fill(tower, targetFor(tower, "B")!), false);
    world.stock.B = 2;
    world.stock.T = world.stock.P = Number(stocked);
    start(1, "build", "B");
    until(() => tower.post);
    assert.equal(tower.access, 0);
    assert.equal(world.stock.B, 2);
    until(() => player.play!.summary.placed === 2);
    assert.equal(tower.access, 1);
    assert.equal(tower.post, false);
    assert.equal(world.stock.B + world.stock.P + world.stock.T, 0);
    assert.equal(player.skills.scaffold, 2);
    assert.equal(player.play!.summary.runs, 3);
    assert.deepEqual(changes.events.map(e => e.action), stocked ? ["post", "deck", "place", "place"]
      : ["wood", "P", "T", "post", "wood", "P", "deck", "place", "place"]);
    assert.equal(changes.notices.length, 1);
  }
});

test("every blueprint cell has one legal material, including the summit and the last floor", () => {
  const world = newWorld();
  for (const b of world.sites) {
    assert.equal(side(b), b.key === "tower" ? 35 : 150);
    const expected = { ...b.remaining };
    while (b.z < b.levels) {
      b.access = b.z;
      const layer = b.z;
      if (b.key === "tower") assert.equal(targetFor(b, "G"), null);
      if (layer === 74) assert.equal(b.left, 4);
      while (b.z === layer) {
        const cell = targetFor(b, "auto")!;
        expected[cell.m] = expected[cell.m]! - 1;
        assert.ok(fill(b, cell));
      }
    }
    assert.equal(b.built, b.key === "tower" ? 14700 : 573800);
    assert.ok(Object.values(expected).every(n => n === 0));
    assert.deepEqual(b.remaining, expected);
    assert.equal(targetFor(b, "auto"), null);
  }
});

test("reject malformed orders, fake materials and non-finite destinations", () => {
  assert.equal(parseOrder({ site: 2, mode: "chain", material: "P" }), null);
  assert.equal(parseOrder({ site: 0, mode: "stock", material: "auto" }), null);
  assert.equal(parseOrder({ site: 1, mode: "build", material: "C" }), null);
  assert.equal(parseOrder({ site: 0, mode: "toString", material: "S" }), null);
  const { act } = builder();
  assert.ok(act("move", { x: Infinity, y: 0 }));
});

test("continuing along a resource road never backtracks to the plaza", () => {
  const pit = destination("clay");
  const way = road(1580, 900);
  const mid = along(way, pit, 0.5).trail;
  assert.equal(journey(way, pit).length, 2 * (900 - 395));
  assert.equal(journey(way, mid).length + journey(mid, pit).length, journey(way, pit).length);
  assert.deepEqual(mid[0], way[0]);
});

test("interrupted chains leave distinct iterations in the job history", () => {
  const { player, changes, start, act, until } = builder();
  start(0, "chain", "C");
  until(() => player.play!.carry === "clay");
  act("stop");
  start(0, "chain", "C");
  until(() => player.play!.summary.placed === 1);
  assert.deepEqual(changes.events.map(e => e.iteration), [1, 2, 2, 2, 2]);
  assert.deepEqual(changes.events.map(e => e.finished), [false, false, false, false, true]);
  assert.deepEqual(changes.events.map(e => e.seq), [1, 2, 3, 4, 5]);
  assert.equal(player.play!.summary.runs, 1);
});
