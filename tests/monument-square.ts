import { test } from "node:test";
import assert from "node:assert/strict";
import { advance, close, command, join, newPlayer, type Changes } from "../src/monument-square/game";
import { skillNames, truckLimit, extendTower, resources, pixelsPerMetre, loadLimit, speed, capacity, fill, newWorld, parseOrder, progress, side, targetFor, tick, type Order } from "../src/monument-square/model";
import { avenue, along, destination, journey, road, heading, outerStops } from "../src/monument-square/routes";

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

test("every skill has 98 evenly scaled promotions and retains practice past level 99", () => {
  for (const skill of skillNames) {
    let count = 0;
    for (let n = 0; n <= 98; n++) {
      const skills = { [skill]: count };
      const info = progress(skills, skill);
      assert.equal(info.level, n + 1);
      if (n) assert.equal(progress({ [skill]: count - 1 }, skill).next, count);
      if (skill === "strength") assert.equal(loadLimit(skills), 1 + Math.round(60 * n / 98));
      else if (skill === "speed") assert.equal(speed(skills), 3 + 30 * n / 98);
      else assert.equal(info.duration, 5000 / (1 + 15 * n / 98));
      if (n < 98) {
        assert.ok(info.next && info.next > count);
        count = info.next;
      } else {
        assert.equal(info.next, null);
        const capped = progress({ [skill]: count + 1 }, skill);
        assert.deepEqual(capped, { ...info, count: count + 1 });
      }
    }
  }
  assert.equal(progress({ clay: 48020 }, "S").duration, 5000);
});

test("maximum work rate preserves every iteration across a delayed sync", () => {
  const { world, player, changes, start, step, time } = builder();
  player.skills.clay = 48020;
  start(0, "step", "clay");
  step();
  const now = time() + 59000;
  advance(world, player, now, changes);
  advance(world, player, now, changes);
  assert.equal(changes.events.length, 188);
  changes.events.forEach((event, i) => assert.equal(event.time, time() + (i + 1) * 312.5));
  close(world, player, now);
  assert.equal(player.total, 188);
});

test("late and duplicate syncs preserve deadlines, skill gains and a single posted score", () => {
  const { world, player, changes, start, step, time } = builder();
  start(0, "step", "clay");
  assert.equal(player.play!.phase!.duration, journey(player.play!.trail, destination("clay")).duration);
  step();
  assert.equal(changes.events.length, 0);
  const now = time() + 5 * tick;
  advance(world, player, now, changes);
  advance(world, player, now, changes);
  assert.deepEqual(changes.events.map(e => e.iteration), [1, 2, 3, 4, 5]);
  assert.equal(player.play!.phase!.duration, 5000 / (1 + 15 / 98));
  assert.equal(player.total, 0);
  assert.equal(world.outer.clay, 5);
  assert.equal(world.stock.clay, 0);
  close(world, player, now);
  close(world, player, now);
  assert.equal(player.total, 5);
  assert.equal(player.receipt!.runs, 5);
  join(player, now);
  assert.equal(player.skills.clay, 5);
  assert.ok(player.skills.speed! > 0);
  assert.equal(player.play!.summary.score, 0);
  assert.deepEqual(builder(world).player.skills, {});
});

test("a job owns movement, an interrupted walk reverses safely and a load returns once", () => {
  const { world, player, changes, start, act, step, time } = builder();
  const from = road(11520, avenue + 16);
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
  assert.equal(world.outer.clay, 1);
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
  assert.equal(b.player.skills.place, undefined);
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
    assert.equal(b.built, b.key === "tower" ? 58800 : 573800);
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
  const way = road(11520, 6000);
  const mid = along(way, pit, 0.5).trail;
  assert.equal(journey(way, pit).length, 2 * (6000 - 1840));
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

test("every tile edge measures one metre, independent of site", () => {
  for (const b of newWorld().sites) {
    assert.equal(Math.hypot(b.w, b.w), pixelsPerMetre);
  }
  assert.equal(loadLimit({ strength: 500 }), 2);
  assert.equal(loadLimit({ strength: 7000 }), 5);
  assert.equal(loadLimit({ strength: 809480 }), 61);
  assert.equal(truckLimit({ strength: 809480 }), 244);
  assert.equal(speed({ speed: 809480 }), 33);
});

test("empty distances train speed and loaded distances train strength, including partial trips", () => {
  const { player, world, start, step, time, changes } = builder();
  start(0, "chain", "C");
  const walk = player.play!.phase!;
  const distance = journey(player.play!.trail, walk.to!).length / pixelsPerMetre;
  assert.ok(journey(player.play!.trail, walk.to!, { speed: 500 }).duration < walk.duration);
  step();
  assert.equal(player.skills.speed, distance);
  assert.equal(player.skills.strength, undefined);
  step();
  const next = player.play!.phase!;
  const loaded = journey(player.play!.trail, next.to!).length / pixelsPerMetre;
  command(world, player, { action: "pause" }, time() + next.duration / 2);
  advance(world, player, time() + next.duration, changes);
  close(world, player, time() + next.duration);
  assert.ok(Math.abs(player.skills.strength! - loaded / 2) < 1e-8);
  assert.equal(player.skills.speed, distance);
  assert.equal(player.total, 1);
  assert.equal(world.outer.clay, 1);
});

test("five pieces share a journey and retain independent work, placement and history", () => {
  const { player, world, start, until, changes } = builder();
  player.skills.strength = 7000;
  start(0, "chain", "C");
  until(() => player.play!.summary.placed === 5);
  assert.equal(world.sites[0].built, 5);
  assert.equal(player.play!.summary.score, 20);
  assert.equal(player.play!.summary.runs, 5);
  for (let i = 1; i <= 5; i++) {
    assert.deepEqual(changes.events.filter(e => e.iteration === i).map(e => e.action), ["clay", "S", "C", "place"]);
  }
  assert.equal(player.play!.carry, null);
});

test("stopping midway through a batch returns converted and raw items exactly once", () => {
  const { player, world, start, until, act, time } = builder();
  player.skills.strength = 7000;
  start(0, "stock", "C");
  until(() => player.skills.S === 2);
  const edit: Changes = { events: [], notices: [] };
  command(world, player, { action: "stop" }, time(), edit);
  assert.deepEqual(edit.deposits, [
    { item: "S", quantity: 2, depot: "Central" },
    { item: "clay", quantity: 3, depot: "Outer" },
  ]);
  assert.equal(player.play!.carry, null);
  assert.deepEqual(player.play!.extras, []);
  act("stop");
  assert.equal(world.outer.clay, 3);
  assert.equal(world.stock.S, 2);
  assert.equal(player.play!.summary.score, 7);
});

test("a lost placement race returns the whole unused load", () => {
  const world = newWorld();
  world.stock.B = 8;
  const a = builder(world), b = builder(world);
  for (const worker of [a, b]) {
    worker.player.skills.strength = 7000;
    worker.start(1,"build","B");
    worker.step();
  }
  assert.equal(world.stock.B, 0);
  a.until(() => world.sites[1].built === 1);
  b.until(() => b.player.play!.carry === null);
  assert.equal(world.stock.B, 3);
  a.act("stop");
  assert.equal(world.stock.B, 7);
  assert.equal(b.player.play!.summary.score, 0);
});

test("timber storage fills only the missing slots", () => {
  const { world, player, start, until } = builder();
  world.stock.T = capacity - 3;
  player.skills.strength = 7000;
  start(2,"stock","T");
  until(() => world.stock.T === capacity);
  assert.equal(player.play!.summary.runs, 3);
  assert.equal(player.play!.summary.score, 9);
  assert.equal(player.play!.carry, null);
});

test("raw gathering feeds only the local store and logistics supplies the workshops", () => {
  for (const resource of resources) {
    const { world, player, start, until, act, changes } = builder();
    start(3, "step", resource);
    until(() => world.outer[resource] === 6);
    act("stop");
    assert.equal(world.stock[resource], 0);
    const skills = { ...player.skills };
    start(3, "haul", resource);
    assert.ok(player.play!.truck);
    const drive = player.play!.phase!;
    assert.equal(drive.duration, Math.ceil(journey(player.play!.trail,drive.to!,skills).duration/2));
    until(() => !!player.play!.carry);
    assert.equal(world.outer[resource], 2);
    assert.equal(world.stock[resource], 0);
    until(() => world.stock[resource] === 4);
    assert.equal(changes.events.at(-1)!.quantity, 4);
    until(() => world.stock[resource] === 6);
    assert.equal(world.outer[resource], 0);
    assert.equal(player.play!.summary.score, 8);
    assert.equal(player.play!.summary.runs, 8);
    assert.deepEqual(player.skills, skills);
    act("stop");
    assert.equal(player.play!.truck, false);
  }
});

test("truck capacity scales with strength and canceled freight returns only to the source", () => {
  const { world, player, start, step, act, changes } = builder();
  player.skills.strength = 809480;
  world.outer.ore = 244;
  start(3,"haul","ore");
  step();
  assert.equal(player.play!.extras!.length, 243);
  assert.equal(world.outer.ore, 0);
  act("pause");
  act("end");
  act("end");
  assert.equal(world.outer.ore, 244);
  assert.equal(world.stock.ore, 0);
  assert.equal(changes.events.length, 0);
});

test("trucks recheck availability and free space at both ends", () => {
  const world = newWorld();
  const a = builder(world), b = builder(world);
  world.outer.sand = 6;
  world.stock.sand = capacity - 4;
  a.start(3,"haul","sand");
  b.start(3,"haul","sand");
  a.step();
  b.step();
  assert.equal(world.outer.sand,0);
  b.step();
  b.step();
  a.step();
  a.step();
  assert.equal(world.stock.sand,capacity);
  assert.equal(world.outer.sand,2);
  assert.equal(a.changes.events[0].quantity,2);
  assert.equal(b.changes.events[0].quantity,2);
  assert.ok(a.player.play!.plan!.wait);
});

test("depot roads and loading approaches exercise eight truck directions", () => {
  const directions = new Set<number>();
  for (const stop of Object.values(outerStops)) {
    const path = journey(destination(stop),destination("hubBin")).points;
    for (let i=1; i<path.length; i++) {
      directions.add(heading(path[i-1],path[i]));
      directions.add(heading(path[i],path[i-1]));
    }
  }
  assert.equal(directions.size,8);
  assert.equal(parseOrder({site:3,mode:"haul",material:"C"}),null);
  assert.equal(parseOrder({site:1,mode:"haul",material:"ore"}),null);
});

test("outer storage reaches 400 and resumes after a withdrawal", () => {
  const { world, start, until, step, player } = builder();
  assert.equal(capacity, 400);
  world.outer.ore = 399;
  start(3, "step", "ore");
  until(() => world.outer.ore === 400);
  step();
  assert.equal(player.play!.plan!.wait, "Outer storage full");
  world.outer.ore--;
  step();
  step();
  assert.equal(world.outer.ore, 400);
  assert.equal(player.skills.ore, 2);
});

test("stopping a paused truck stores the load once even if the source refilled", () => {
  const { world, player, start, step, act, time } = builder();
  world.outer.wood = capacity;
  start(3, "haul", "wood");
  step();
  act("pause");
  assert.equal(world.outer.wood, capacity - 4);
  world.outer.wood = capacity;
  const edit: Changes = { events: [], notices: [] };
  command(world, player, { action: "stop" }, time(), edit);
  act("stop");
  assert.deepEqual(edit.deposits, [{ item: "wood", quantity: 4, depot: "Outer" }]);
  assert.equal(world.outer.wood, capacity + 4);
  assert.equal(world.stock.wood, 0);
  assert.equal(player.play!.summary.score, 0);
});

test("a partly built 12-floor tower gains 36 floors exactly once", () => {
  const b = newWorld().sites[1];
  Object.assign(b, { levels: 12, total: 14700, remaining: { B: 2940, M: 7056, G: 4704 } });
  assert.ok(fill(b, targetFor(b, "B")!));
  const next = targetFor(b, "B");
  extendTower(b);
  extendTower(b);
  assert.equal(b.levels, 48);
  assert.equal(b.total, 58800);
  assert.equal(b.built, 1);
  assert.equal(b.left, 1224);
  assert.deepEqual(b.remaining, { B: 11759, M: 28224, G: 18816 });
  assert.deepEqual(targetFor(b, "B"), next);
});

test("a previously finished tower needs scaffolding before floor 13", () => {
  const world = newWorld();
  const b = world.sites[1];
  Object.assign(b, { levels: 12, total: 14700, built: 14700, z: 12, access: 11,
    left: 0, beams: 0, cursor: { B: 1225 }, remaining: { B: 0, M: 0, G: 0 } });
  extendTower(b);
  assert.equal(b.left, 1225);
  assert.equal(b.beams, 245);
  assert.equal(targetFor(b, "auto")!.k, 0);
  assert.equal(fill(b, targetFor(b, "B")!), false);
  const a = builder(world);
  a.start(1, "chain", "auto");
  a.until(() => b.built === 14701);
  assert.equal(b.access, 12);
});

test("builders extend the last scaffold and reach floor 48", () => {
  const world = newWorld();
  const b = world.sites[1];
  Object.assign(b, { z: 47, access: 46, built: 47 * 1225, remaining: { B: 245, M: 588, G: 392 } });
  world.stock.T = world.stock.P = world.stock.B = 1;
  const a = builder(world);
  a.start(1, "build", "B");
  a.until(() => b.built === 47 * 1225 + 1);
  assert.equal(b.access, 47);
  assert.deepEqual(a.changes.events.map(e => e.action), ["post", "deck", "place"]);
  assert.deepEqual(a.changes.events.at(-1)!.cell, [47, 0, 0]);
});
