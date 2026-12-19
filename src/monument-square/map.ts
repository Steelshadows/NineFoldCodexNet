import { buildings, keiTruck, warehouses, overview, scene, worker } from "./art";
import { load, type Motion } from "./game";
import { mapWidth, mapHeight, tower, tick, type Action, type World } from "./model";
import { along, avenue, heading, loadingBay, outerStops, clamp, stations, type Point, type Stop } from "./routes";
import type { Message, Peer, Snapshot } from "./store";

const $ = (id: string) => document.getElementById(id)!;
const map = document.querySelector<SVGSVGElement>("#map")!;
// Workers' HTMLRewriter and the DOM define incompatible Element.remove types.
const picker = $("jump") as unknown as HTMLSelectElement;
const controls = map.parentElement!.querySelector<HTMLElement>(".camera")!;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let cx = 11520, cy = 8650, viewWidth = 1240, tracking = false;
let driving = false;
let position: Point = [11520, avenue + 16];

function camera() {
  if (!map.clientWidth || !map.clientHeight) return;
  const ratio = map.clientHeight / map.clientWidth;
  // Reserve space for the cab, nameplate and the two rows of map controls.
  const minimum = tracking && driving ? 205 * map.clientWidth / Math.max(100, map.clientHeight - 112) : 0;
  const frameTower = picker.value === "tower";
  const paddingTop = frameTower ? $("expand").offsetTop + $("expand").offsetHeight + 8 : 0;
  const paddingBottom = frameTower && controls.offsetHeight ? map.clientHeight - controls.offsetTop + 8 : 0;
  const towerHeight = tower.levels * tower.h + tower.base * tower.w;
  const w = frameTower ? Math.max(2800, (towerHeight + 240) * map.clientWidth / Math.max(80, map.clientHeight - paddingTop - paddingBottom)) :
    picker.value === "all" ? Math.max(mapWidth, mapHeight / ratio) :
    Math.min(Math.max(viewWidth, minimum), mapHeight / ratio);
  const h = w * ratio;
  if (tracking) {
    cx = position[0];
    cy = position[1] - (driving ? 12 : 30);
  }
  const left = w >= mapWidth ? (mapWidth - w) / 2 : clamp(cx - w / 2, 0, mapWidth - w);
  const top = frameTower ? cy - h / 2 + (paddingBottom - paddingTop) * w / (2 * map.clientWidth) : h >= mapHeight ? (mapHeight - h) / 2 : clamp(cy - h / 2, 0, mapHeight - h);
  const far = w > 4200;
  $("land").style.display = far ? "none" : "";
  $("overview").style.display = far ? "" : "none";
  $("landmarks").style.display = picker.value === "all" ? "" : "none";
  map.setAttribute("viewBox", [left, top, w, h].join(" "));
}

export function follow(enabled: boolean) {
  if (enabled && !tracking) viewWidth = Math.min(viewWidth, 640);
  tracking = enabled;
  picker.value = "pan";
  $("follow").textContent = enabled ? "Following" : "Follow";
  $("follow").setAttribute("aria-pressed", String(enabled));
  camera();
}

function zoom(f: number) {
  viewWidth = clamp(Math.min(map.viewBox.baseVal.width, mapHeight * map.clientWidth / map.clientHeight) * f, 340, mapWidth);
  picker.value = "pan";
  camera();
}

export function setupMap(walk: (x: number, y: number) => void) {
  const background = document.createElementNS(map.namespaceURI!, "g");
  background.id = "overview";
  background.innerHTML = overview();
  map.insertBefore(background, $("land"));
  const labels = document.createElementNS(map.namespaceURI!, "g");
  labels.id = "landmarks";
  map.insertBefore(labels, $("trail"));
  $("land").innerHTML = scene() + '<g id="warehouses"></g>';
  for (const key of ["wood","clay","ore","sand","pyramid","tower","P","B"] as const) {
    const [label, x, y] = stations[key];
    const node = document.createElementNS("http://www.w3.org/2000/svg", "text");
    node.textContent = label;
    node.setAttribute("x", String(clamp(x, 2150, mapWidth - 2150)));
    node.setAttribute("y", String(key === "pyramid" ? 6000 : key === "tower" ? 7400 : key === "P" ? 9950 : key === "sand" ? 10000 : key === "B" ? 8780 : y + 1000));
    labels.appendChild(node);
  }
  picker.onchange = () => {
    const k = picker.value;
    follow(false);
    picker.value = k;
    if (k === "hub") { cx = 11520; cy = 8650; viewWidth = 1240; }
    else if (k === "all") { cx = mapWidth/2; cy = mapHeight/2; }
    else if (k === "pyramid" || k === "tower") {
      const pyramid = k === "pyramid";
      cx = stations[k][1];
      cy = pyramid ? 5620 : tower.y - tower.levels * tower.h / 2;
      viewWidth = pyramid ? Math.max(11200, 9700 * map.clientWidth/map.clientHeight) : 2800;
    }
    else if (k === "hubBin" || Object.values(outerStops).some(stop => stop === k)) {
      const [x,y] = loadingBay(k as Stop);
      cx = x + (k === "hubBin" ? 160 : x < stations[k as Stop][1] ? -80 : 80);
      cy = y + (k === "hubBin" ? 36 : -20);
      viewWidth = 780;
    }
    else if (Object.hasOwn(stations, k)) {
      const [, x, y] = stations[k as Stop];
      cx = x;
      cy = y + (k === "ore" ? -175 : y < avenue ? -120 : 90);
      viewWidth = k === "P" ? 940 : 795;
    }
    camera();
  };
  $("follow").onclick = () => follow(!tracking);
  $("plus").onclick = () => zoom(0.75);
  $("minus").onclick = () => zoom(1 / 0.75);

  let drag: { x: number; y: number; cx: number; cy: number; pan: boolean } | null = null;
  map.onpointerdown = e => {
    map.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, cx, cy, pan: false };
  };
  map.onpointermove = e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.pan && Math.hypot(dx, dy) > 6) {
      drag.pan = true;
      follow(false);
    }
    if (!drag.pan) return;
    const scale = map.viewBox.baseVal.width / map.clientWidth;
    cx = clamp(drag.cx - dx * scale, 0, mapWidth);
    cy = clamp(drag.cy - dy * scale, 0, mapHeight);
    camera();
  };
  map.onpointercancel = () => { drag = null; };
  map.onpointerup = e => {
    if (drag && !drag.pan) {
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(map.getScreenCTM()!.inverse());
      walk(p.x, p.y);
    }
    drag = null;
  };
  const keys: Record<string, Point> = {
    ArrowLeft: [-70, 0], ArrowRight: [70, 0], ArrowUp: [0, -70], ArrowDown: [0, 70],
    a: [-70, 0], d: [70, 0], w: [0, -70], s: [0, 70],
  };
  map.onkeydown = e => {
    if (e.repeat || !Object.hasOwn(keys, e.key)) return;
    e.preventDefault();
    const [dx, dy] = keys[e.key];
    walk(position[0] + dx, position[1] + dy);
  };
  new ResizeObserver(camera).observe(map);
  camera();
}

let drawn = "", inventory = "";
export function drawSites(world: World) {
  const stock = JSON.stringify([world.outer,world.stock]);
  if (stock !== inventory) {
    inventory = stock;
    $("warehouses").innerHTML = warehouses(world);
  }
  const version = JSON.stringify(world.sites);
  if (version === drawn) return;
  drawn = version;
  $("buildings").innerHTML = buildings(world.sites);
  for (const b of world.sites) {
    $(b.key).querySelector("span")!.textContent = Math.floor(b.built / b.total * 100) + "%";
  }
}

function location(m: Motion, now: number) {
  const { phase, paused, trail } = m;
  if (!phase?.to) return { trail, remaining: [] };
  const elapsed = (paused ?? now) - phase.start;
  const fraction = reduced.matches && elapsed < phase.duration ? Math.floor(elapsed / tick) * tick : elapsed;
  return along(trail, phase.to, fraction / phase.duration);
}

const crowd = new Map<string, SVGGElement>();
const speech = new Map<string, { el: HTMLDivElement; until: number }>();

function drawBuilder(group: Element, m: Motion, hat: string, shirt: string, name: string, action?: Action) {
  if (m.truck) return;
  const pose = m.paused !== null ? undefined : m.phase?.to ? "walk" : action;
  const items = load(m);
  const signature = JSON.stringify([pose, items, hat, shirt, name]);
  if (group.getAttribute("data-pose") === signature) return;
  group.setAttribute("data-pose", signature);
  const ring = group.id === "me" ? '<ellipse rx="23" ry="9" stroke="white" stroke-width="4" fill="#ed943d"/>' : "";
  group.innerHTML = ring + worker(hat, shirt, name, items, pose);
}

function drive(group: Element, m: Motion, remaining: Point[], name: string, accent: string) {
  const end = m.phase?.to;
  const direction = remaining.length > 1 ? heading(remaining[0],remaining[1]) :
    end && end.length > 1 ? heading(end[end.length-2],end[end.length-1]) : m.facing ?? 1;
  const pose = ["kei",direction,m.carry,m.extras?.length,name,accent].join("|");
  if (group.getAttribute("data-pose") === pose) return;
  group.setAttribute("data-pose",pose);
  group.innerHTML = keiTruck(direction,load(m),name,accent);
}

function updatePeer(peer: Peer, index: number) {
  let group = crowd.get(peer.tag);
  if (!group) {
    group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    crowd.set(peer.tag, group);
    $("crowd").appendChild(group);
  }
  const palette = ["#4c82d6", "#bc5075", "#2c9367", "#9955af"];
  drawBuilder(group, peer, palette[index % 4], palette[(index + 2) % 4], peer.name, peer.action);
}

export function drawPlayers(snapshot: Snapshot, messages: Message[]) {
  const { peers, player, now } = snapshot;
  const play = player.play;
  if (driving !== !!play?.truck) {
    driving = !!play?.truck;
    if (tracking) camera();
  }
  $("online").textContent = (peers.length + Number(!!play)) + " online";
  if (play) drawBuilder($("me"), play, "#ff912a", "#ed7036", "You", play.plan?.steps[play.plan.index]?.action);
  else {
    $("me").replaceChildren();
    $("me").removeAttribute("data-pose");
  }
  for (const [tag, group] of crowd) {
    if (peers.some(p => p.tag === tag)) continue;
    group.remove();
    crowd.delete(tag);
  }
  peers.forEach(updatePeer);
  speech.clear();
  $("bubbles").replaceChildren();
  for (const m of messages.slice().reverse()) {
    if (!m.tag || speech.has(m.tag) || now - m.time >= 6000) continue;
    if (m.tag !== player.tag && !crowd.has(m.tag)) continue;
    const el = document.createElement("div");
    el.className = "bubble";
    el.textContent = m.body.length > 42 ? m.body.slice(0, 40) + "…" : m.body;
    $("bubbles").appendChild(el);
    speech.set(m.tag, { el, until: m.time + 6000 });
  }
  const dest = play?.phase?.to?.at(-1);
  $("trail").innerHTML = dest ? '<polyline fill="none" stroke="#174733" stroke-width="6" stroke-dasharray="4 12" stroke-linecap="round"/>' +
    '<ellipse cx="' + dest[0] + '" cy="' + dest[1] + '" rx="22" ry="10" fill="#ffe585" stroke="#13734c" stroke-width="5"/>' : "";
  map.dataset.busy = String(!!play?.order);
}

function placeAvatar(group: Element, tag: string, [x, y]: Point, carrying: boolean, now: number, localTop: number) {
  const transform = "translate(" + x + " " + y + ")";
  if (group.getAttribute("transform") !== transform) group.setAttribute("transform", transform);
  const bubble = speech.get(tag);
  if (!bubble) return;
  if (now > bubble.until) {
    bubble.el.remove();
    speech.delete(tag);
    return;
  }
  const v = map.viewBox.baseVal;
  const left = (x - v.x) / v.width;
  const top = y - (group.querySelector("[data-facing]") ? 118 : carrying ? 96 : 55);
  const visible = left >= 0 && left <= 1 && y >= v.y && y <= v.y + v.height;
  bubble.el.hidden = !visible;
  if (!visible) return;
  // Keep the text above the local helmet and cargo when builders cluster.
  const near = Math.abs(x - position[0]) < v.width * 0.26 && top < position[1] + v.height * 0.25;
  const anchor = near ? Math.min(top, localTop) : top;
  bubble.el.style.left = clamp(left * 100, 23, 77) + "%";
  bubble.el.style.top = "calc(" + (anchor - v.y) / v.height * 100 + "% - 8px)";
}

export function animate(snapshot: Snapshot, now: number) {
  const { player, peers } = snapshot;
  if (!player.play) return;
  const { trail, remaining } = location(player.play, now);
  const point = trail.at(-1)!;
  const moved = point[0] !== position[0] || point[1] !== position[1];
  position = point;
  if (tracking && moved) camera();
  if (player.play.phase?.to) $("trail").querySelector("polyline")?.setAttribute("points", remaining.join(" "));
  if (player.play.truck) drive($("me"),player.play,remaining,"You","#ef832a");
  const localTop = point[1] - (player.play.truck ? 118 : player.play.carry ? 96 : 55);
  placeAvatar($("me"), player.tag, point, !!player.play.carry, now, localTop);
  // Separate builders at the same station so names and loads remain visible.
  const occupied = [point];
  for (const peer of peers) {
    const motion = location(peer, now);
    const [x, y] = motion.trail.at(-1)!;
    if (peer.truck) drive(crowd.get(peer.tag)!,peer,motion.remaining,peer.name,"#278ace");
    let u = x;
    const gap = peer.truck || player.play.truck ? 166 : 110;
    while (occupied.some(([a, b]) => Math.abs(a - u) < gap && Math.abs(b - y) < 45)) u += gap;
    occupied.push([u, y]);
    placeAvatar(crowd.get(peer.tag)!, peer.tag, [u, y], !!peer.carry, now, localTop);
  }
}
