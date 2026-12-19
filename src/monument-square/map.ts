import { buildings, scene, worker } from "./art";
import type { Motion } from "./game";
import { tick, type World } from "./model";
import { along, avenue, clamp, stations, type Point, type Stop } from "./routes";
import type { Message, Peer, Snapshot } from "./store";

const $ = (id: string) => document.getElementById(id)!;
const map = document.querySelector<SVGSVGElement>("#map")!;
// Workers' HTMLRewriter and the DOM define incompatible Element.remove types.
const picker = $("jump") as unknown as HTMLSelectElement;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let cx = 1590, cy = 981, viewWidth = 1240, tracking = false;
let position: Point = [1580, 1120];

function camera() {
  if (!map.clientWidth || !map.clientHeight) return;
  const ratio = map.clientHeight / map.clientWidth;
  const w = picker.value === "all" ? Math.max(3200, 1900 / ratio) : Math.min(viewWidth, 1900 / ratio);
  const h = w * ratio;
  if (tracking) {
    cx = position[0];
    cy = position[1] - 30;
  }
  const left = w >= 3200 ? (3200 - w) / 2 : clamp(cx - w / 2, 0, 3200 - w);
  const top = h >= 1900 ? (1900 - h) / 2 : clamp(cy - h / 2, 0, 1900 - h);
  map.setAttribute("viewBox", [left, top, w, h].join(" "));
}

export function follow(enabled: boolean) {
  if (enabled && !tracking) viewWidth = Math.min(viewWidth, 790);
  tracking = enabled;
  picker.value = "pan";
  $("follow").textContent = enabled ? "Following" : "Follow";
  $("follow").setAttribute("aria-pressed", String(enabled));
  camera();
}

function zoom(f: number) {
  viewWidth = clamp(Math.min(map.viewBox.baseVal.width, 1900 * map.clientWidth / map.clientHeight) * f, 340, 3300);
  picker.value = "pan";
  camera();
}

export function setupMap(walk: (x: number, y: number) => void) {
  $("land").innerHTML = scene();
  picker.onchange = () => {
    const k = picker.value;
    follow(false);
    picker.value = k;
    if (k === "hub") { cx = 1590; cy = 981; viewWidth = 1240; }
    else if (k === "all") { cx = 1600; cy = 950; }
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
    cx = clamp(drag.cx - dx * scale, 0, 3200);
    cy = clamp(drag.cy - dy * scale, 0, 1900);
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

let drawn = "";
export function drawSites(world: World) {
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

function updatePeer(peer: Peer, index: number) {
  let group = crowd.get(peer.tag);
  if (!group) {
    group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    crowd.set(peer.tag, group);
    $("crowd").appendChild(group);
  }
  const palette = ["#4c82d6", "#bc5075", "#2c9367", "#9955af"];
  group.innerHTML = worker(0, 0, palette[index % 4], palette[(index + 2) % 4], peer.name, peer.carry);
}

export function drawPlayers(snapshot: Snapshot, messages: Message[]) {
  const { peers, player, now } = snapshot;
  const play = player.play;
  $("online").textContent = (peers.length + Number(!!play)) + " online";
  $("me").innerHTML = play ? '<ellipse rx="23" ry="9" stroke="white" stroke-width="4" fill="#ed943d"/>' +
    worker(0, 0, "#ff912a", "#ed7036", "You", play.carry) : "";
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
  const top = y - (carrying ? 96 : 55);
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
  const localTop = point[1] - (player.play.carry ? 96 : 55);
  placeAvatar($("me"), player.tag, point, !!player.play.carry, now, localTop);
  // Separate builders at the same station so names and loads remain visible.
  const occupied = [point];
  for (const peer of peers) {
    const [x, y] = location(peer, now).trail.at(-1)!;
    let u = x;
    while (occupied.some(([a, b]) => Math.abs(a - u) < 52 && Math.abs(b - y) < 28)) u += 66;
    occupied.push([u, y]);
    placeAvatar(crowd.get(peer.tag)!, peer.tag, [u, y], !!peer.carry, now, localTop);
  }
}
