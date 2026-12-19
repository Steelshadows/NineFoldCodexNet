import { icon, units } from "./art";
import { animate, drawPlayers, drawSites, follow, setupMap } from "./map";
import {
  actions, api, capacity, maxLevel, raw, truckLimit, loadLimit, speed, names, newWorld, options, progress, skillFor, skillLabel, skillNames,
  type Mode, type Order, type Site, type Skill,
} from "./model";
import { nextPhase, planOrder } from "./orders";
import { stations } from "./routes";
import type { Message, Snapshot } from "./store";

const $ = <T = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (id: string) => $<HTMLButtonElement>(id);
const main = document.querySelector("main")!;
const welcome = $<HTMLDialogElement>("welcome");
const sheet = $<HTMLDialogElement>("sheet");
const mode = $<HTMLSelectElement>("mode");
const form = $<HTMLFormElement>("chatForm");
const input = form.querySelector("input")!;
const selected: Order = { site: 0, mode: "chain", material: "auto" };
const muted = new Map<string, string>();
if (document.documentElement.dataset.theme === "system") {
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const syncTheme = () => { document.documentElement.dataset.theme = dark.matches ? "dark" : "light"; };
  dark.addEventListener("change", syncTheme);
  syncTheme();
}
let bubbles = true;
let snapshot: Snapshot | null = null;
let delta = 0;
let timer = 0;
let alertTimer = 0;
let queue = Promise.resolve();
let online = true;
let sheetView: "skills" | "session" | "people" | "settings" | "message" | null = null;

function text(id: string, value: string) {
  if ($(id).textContent !== value) $(id).textContent = value;
}

function notify(message: string) {
  if (welcome.open) {
    text("entryError", message);
    return;
  }
  clearTimeout(alertTimer);
  const el = $("feedback");
  el.hidden = false;
  el.textContent = message;
  alertTimer = window.setTimeout(() => { el.hidden = true; }, 4800);
}

function showLobby(message = "") {
  main.inert = true;
  button("session").disabled = true;
  sheet.close();
  text("entryError", message);
  if (!welcome.open) welcome.showModal();
}

function schedule() {
  clearTimeout(timer);
  const play = snapshot?.player.play;
  if (!play) return;
  const phase = play.phase;
  const due = phase && play.paused === null ? phase.start + phase.duration - Date.now() - delta : Infinity;
  const interval = document.hidden ? 10_000 : Math.min(2500, Math.max(300, due + 40));
  timer = window.setTimeout(() => send("sync"), online ? interval : 5000);
}

// Serialize input and heartbeats per tab. Only show work the server accepted.
function send(action: string, fields: Record<string, unknown> = {}) {
  const play = snapshot?.player.play?.summary.id;
  clearTimeout(timer);
  queue = queue.then(async () => {
    if (action !== "join" && (!play || snapshot?.player.play?.summary.id !== play)) return;
    try {
      const response = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, play, ...fields }),
        signal: AbortSignal.timeout(12_000),
      });
      if (response.redirected || response.status === 401 || response.status === 403) {
        snapshot = null;
        showLobby("Your sign-in or app access changed. Return to Home to continue.");
        return;
      }
      if (!response.ok) throw Error("Game unavailable");
      const data: Snapshot = await response.json();
      online = true;
      snapshot = data;
      delta = data.now - Date.now();
      if (action === "join") {
        welcome.close();
        sheet.close();
        main.inert = false;
        button("session").disabled = false;
      }
      if (action !== "join" && data.player.play && data.player.play.summary.id !== play) {
        snapshot = null;
        showLobby("A new session started on another device. Enter to rejoin it.");
        return;
      }
      if (data.error) notify(data.error);
      else if (data.deposits?.length) {
        notify("Stored " + data.deposits.map(({ quantity, item, depot }) =>
          quantity + " × " + names[item] + " (" + depot + ")").join(" · "));
      } else if (action === "chat" && input.value.trim() === fields.text) input.value = "";
      else if (action === "report") notify("Message reported.");
      if (action === "start" || (action === "join" && data.player.play?.order)) follow(true);
      render();
      if (!data.player.play) showSession();
    } catch {
      online = false;
      notify(action === "join" ? "Could not enter the square. Please try again."
        : "Connection interrupted. Checking the server again…");
    } finally {
      button("enter").disabled = false;
      schedule();
    }
  });
  return queue;
}

function enter() {
  button("enter").disabled = true;
  text("entryError", "");
  void send("join");
}

function practice(k: Skill) {
  const info = progress(snapshot!.player.skills, k);
  const value = k === "speed" ? speed(snapshot!.player.skills).toFixed(2) + " m/s" :
    k === "strength" ? loadLimit(snapshot!.player.skills) + (info.level === 1 ? " item" : " items") :
      (info.duration / 1000).toFixed(3) + "s";
  return skillLabel(k) + " · Lv " + info.level + " · " + value;
}

function chooseSite(site: Site) {
  if (snapshot?.player.play?.order || selected.site === site) return;
  selected.site = site;
  if (site === 3) selected.mode = "haul";
  else if (selected.mode === "haul") selected.mode = "chain";
  if (site === 2 && selected.mode !== "step") selected.mode = "stock";
  selected.material = options(site, selected.mode)[0];
  renderOrders();
}

const tabs = ["pyramid", "tower", "timber", "logistics"];
tabs.forEach((id, i) => { button(id).onclick = () => chooseSite(i as Site); });
mode.onchange = () => {
  selected.mode = mode.value as Mode;
  const available = options(selected.site, selected.mode);
  if (!available.includes(selected.material)) selected.material = available[0];
  renderOrders();
};

function renderOrders() {
  if (!snapshot) return;
  const { player, world } = snapshot;
  const play = player.play;
  if (!play) return;
  const { order, carry } = play;
  if (order) Object.assign(selected, order);
  const { site, material } = selected;
  const hauling = selected.mode === "haul";
  const limit = hauling ? truckLimit(player.skills) : loadLimit(player.skills);
  const b = world.sites[site];
  const complete = b && b.z === b.levels;
  const plan = play.plan ?? planOrder(world, selected, player.skills);
  const step = plan.steps[plan.index];
  const phase = play.phase ?? nextPhase(world, site, plan, play.trail, player.skills, snapshot.now);
  const walking = !!phase.to;
  const roaming = !order && !!play.phase;
  const paused = play.paused !== null;
  const name = step && stations[step.stop][0].toLowerCase();
  const item = plan.target?.m ?? material;
  const title = plan.support ? "Scaffold · " + (plan.support === "T" ? "fit stick" : "lay plank")
    : item === "auto" ? "Auto" : selected.mode === "step" ? actions[item] : names[item];
  text("task", roaming ? "Exploring" : plan.wait || (!order ? title
    : walking ? (hauling ? "Driving to " : "Walking to the ") + name : actions[step.action] + " · " + name));
  const holding = carry ? (play.extras?.length ? "Carrying " + (1 + play.extras.length) +
    "/" + limit + " " + names[carry].toLowerCase() : "Carrying 1 " + units[carry]) + " · " : "";
  text("detail", roaming ? "Tap a road to change direction." : plan.wait ?
    (order ? "Waiting automatically · Stop to change jobs" : "Choose another order or explore.")
    : !order ? "Tap to roam · " + (phase.duration / 1000).toFixed(1) + "s " + (walking ? hauling ? "drive to " : "walk to the " : "at the ") + name
    : holding + (paused ? "Paused in place" : walking ? "Next · " + actions[step.action] : "Stop job to roam"));
  const skill = play.phase?.to ? (carry ? "strength" : "speed") : plan.steps.slice(plan.index).map(s => skillFor(s.action)).find(k => k !== null);
  const training = skill && progress(player.skills, skill);
  text("practice", hauling && !roaming ? "Kei truck · " + (speed(player.skills)*2).toFixed(2) + " m/s · " + limit + " slots" : skill && training ? practice(skill) + (training.next ? " · " + Math.floor(training.count) + "/" + training.next + (play.phase?.to ? " m" : "") : " · Max")
    : "Every completed work step trains a skill.");
  text("run", order ? paused ? "Resume" : "Pause" : "Start job");
  button("run").disabled = !!complete && !order;
  $("stop").hidden = !order;
  text("stop", carry ? "Stop & store" : "Stop job");
  mode.value = selected.mode;
  mode.disabled = !!order;
  for (const opt of mode.options) opt.disabled = !options(site, opt.value as Mode).length;
  tabs.forEach((id, i) => {
    $(id).setAttribute("aria-pressed", String(i === site));
    button(id).disabled = !!order && i !== site;
  });
  text("layer", site === 3 ? "Outer → Central" : !b ? "Sawmill" : complete ? "Complete" : (site ? "Floor " : "Tier ") +
    (b.z + 1) + " of " + b.levels + " · " + b.left.toLocaleString() + " left");
  text("binLabel", selected.mode === "step" ? "Step" : "Material");
  if ($("stockLimit")) text("stockLimit", "Shared · " + capacity + " per bin");
  renderBins(snapshot, !!order);

  const batch = (plan.size ?? 1) > 1 ? " " + ((plan.unit ?? 0) + 1) + "/" + plan.size : "";
  const route = plan.steps.map((s, i) => i === plan.index ?
    "<b>" + actions[s.action] + (s.pickup ? "" : batch) + "</b>" : actions[s.action]).join(" → ");
  $("route").innerHTML = route + (plan.support ? (plan.support === "T" ? " → Lay plank" : "") + " → Resume build" : "") ||
    plan.wait || "Choose work";
  const status = !b ? "Timber depots" : complete ? "Monument complete" : b.access < b.z ?
    b.post ? "Stick fitted · plank next" : "Access needed · stick then plank" : b.z ? "Scaffold ready" : "Ground level";
  const target = plan.target;
  const stock = world.stock;
  $("access").innerHTML = "<strong>" + status + "</strong>" +
    speed(player.skills).toFixed(2) + " m/s · Capacity " + loadLimit(player.skills) + " · 1 m² tiles<br>Wood " + stock.wood + " · Planks " + stock.P + " · Sticks " + stock.T +
    (target ? "<br>Target · " + names[target.m] + " · row " + (target.i + 1) + ", column " + (target.j + 1) : "") +
    (b ? "<br>" + b.built.toLocaleString() + " / " + b.total.toLocaleString() + " cells" : "<br>Each stick uses one plank at the sawmill.");
  if (raw(material) && (selected.mode === "step" || hauling)) {
    $("access").innerHTML = "<strong>" + names[material] + " · Outer " + world.outer[material] + "/" + capacity +
      " → Central " + stock[material] + "/" + capacity + "</strong>" +
      (hauling ? "The truck repeats this route at twice your speed with four times your capacity. Use Single step to fill the outer depot."
        : "Gather into the outer depot. Use Logistics to deliver supplies to central workshops.");
  }
  text("points", play.summary.score + (play.summary.score === 1 ? " pt" : " pts"));
}

let lastBins = "";
function renderBins({ world }: Snapshot, busy: boolean) {
  const { site, mode, material } = selected;
  const available = options(site, mode);
  const key = JSON.stringify([selected, busy, world.outer, available.map(m => m === "auto" ? 0 : world.stock[m])]);
  if (lastBins === key) return;
  lastBins = key;
  const list = $("binList");
  const buttons = available.map(m => {
    const el = document.createElement("button");
    el.className = "bin" + (m === material ? " selected" : "");
    el.dataset.item = m;
    el.setAttribute("aria-pressed", String(m === material));
    el.disabled = busy && m !== material;
    const label = m === "auto" ? "Auto · next match" : mode === "step" ? actions[m] : names[m];
    const count = raw(m) && (mode === "step" || mode === "haul") ? world.outer[m] : m === "auto" ? 0 : world.stock[m];
    el.innerHTML = icon(m) + "<span>" + label + "</span>" +
      (m === "auto" ? "" : mode === "haul" ? count + " → " + world.stock[m] : count + "<small>/ " + capacity + "</small>");
    el.onclick = () => {
      selected.material = m;
      renderOrders();
    };
    return el;
  });
  const focus = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.item : null;
  list.replaceChildren(...buttons);
  if (focus) buttons.find(el => el.dataset.item === focus)?.focus({ preventScroll: true });
}

function clock(now: number) {
  const play = snapshot?.player.play;
  if (!play) return;
  const phase = play.phase;
  const elapsed = phase ? (play.paused ?? now) - phase.start : 0;
  const timer = !online ? "Reconnecting" : play.paused !== null ? "Paused" : !phase ? "Ready"
    : play.plan?.wait ? "Waiting" : (Math.max(0, phase.duration - elapsed) / 1000).toFixed(1) + "s";
  text("countdown", timer);
  $("bar").style.width = (phase ? Math.min(100, Math.max(0, elapsed / phase.duration * 100)) : 0) + "%";
  text("drawerTask", $("task").textContent + " · " + timer);
}

function panel(chat: boolean) {
  main.classList.toggle("chatting", chat);
  $("chatTab").setAttribute("aria-pressed", String(chat));
  $("workTab").setAttribute("aria-pressed", String(!chat));
  if (chat) $("messages").scrollTop = $("messages").scrollHeight;
}
$("chatTab").onclick = () => panel(true);
$("backWork").onclick = $("workTab").onclick = () => panel(false);

function full(enabled: boolean) {
  document.body.classList.toggle("full", enabled);
  document.body.classList.remove("open");
  text("expand", enabled ? "Exit full screen" : "Full screen");
  $("drawer").querySelector("b")!.textContent = "Controls";
  if (!enabled) panel(false);
}
$("expand").onclick = async () => {
  if (document.body.classList.contains("full")) {
    full(false);
    if (document.fullscreenElement) await document.exitFullscreen();
  } else {
    full(true);
    try { await document.documentElement.requestFullscreen?.(); } catch { /* The viewport layout still works. */ }
  }
};
document.addEventListener("fullscreenchange", () => full(!!document.fullscreenElement));
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && !document.fullscreenElement && !sheet.open) full(false);
});
$("drawer").onclick = () => {
  const open = document.body.classList.toggle("open");
  $("drawer").querySelector("b")!.textContent = open ? "Hide controls" : "Controls";
};

function append(tag: string, value: string, parent = $("content")) {
  const node = document.createElement(tag);
  node.textContent = value;
  parent.appendChild(node);
  return node;
}

function action(title: string, click: () => void, primary = false) {
  const el = append("button", title, $("sheetActions"));
  if (primary) el.className = "primary";
  el.onclick = click;
}

function openSheet(view: typeof sheetView, title: string) {
  sheetView = view;
  text("heading", title);
  $("content").replaceChildren();
  $("sheetActions").replaceChildren();
  if (!sheet.open) sheet.showModal();
}

function showSkills() {
  if (!snapshot) return;
  openSheet("skills", "Your skills");
  append("p", "All skills reach level " + maxLevel + ". Walk empty to train speed up to 33 m/s. Carry goods to train strength up to 61 items. Practice each job to work up to 16× as fast.");
  for (const k of [...skillNames.slice(-2), ...skillNames.slice(0,-2)]) {
    const { count, next } = progress(snapshot.player.skills, k);
    const row = append("div", "");
    append("strong", practice(k), row);
    const unit = k === "strength" || k === "speed" ? " m" : " steps";
    append("small", Math.floor(count) + unit + " completed · " +
      (next ? Math.ceil(next-count) + unit + " to next level" : "Max level"), row);
  }
}

function showSession(refresh = false) {
  if (!snapshot) return;
  const { player, leaders } = snapshot;
  const summary = player.play?.summary ?? player.receipt;
  if (refresh) $("content").replaceChildren();
  else openSheet("session", player.play ? "Your session" : "Session posted");
  if (summary) {
    append("strong", summary.score + " points · " + summary.runs + " runs · " + summary.placed + " cells");
    append("p", Math.floor(summary.travel / 1000) + "s travel · " + player.total + " posted points");
    for (const [name, job] of Object.entries(summary.jobs)) {
      const line = append("div", "");
      append("strong", name, line);
      append("small", job.runs + " finished runs · " + job.steps + " steps", line);
    }
  }
  if (leaders.length) {
    append("h3", "Top builders");
    for (const leader of leaders) append("div", leader.name + " · " + leader.score + " pts");
  }
  if (player.play) {
    append("p", "Work continues while you review. Ending returns your load and posts your points.");
    if (!refresh) action("End session & post score", () => { void send("end"); }, true);
  } else {
    action("Join again", enter, true);
    action("Home", () => location.assign("/"));
  }
}

function showPeople() {
  if (!snapshot) return;
  openSheet("people", "In the square");
  append("div", snapshot.name + " · You");
  for (const peer of snapshot.peers) {
    append("div", peer.name + " · " + peer.job + (peer.paused ? " · Paused" : "") +
      (peer.extras?.length ? " · Carrying " + (1+peer.extras.length) + " items" : peer.carry ? " · Carrying 1 " + units[peer.carry] : ""));
  }
}

function chatSettings() {
  openSheet("settings", "Chat settings");
  action(bubbles ? "Hide chat bubbles" : "Show chat bubbles", () => {
    bubbles = !bubbles;
    sheet.close();
    render();
  });
  append("p", "Choose a name in Global chat to mute or report a message. Mutes last until you reload.");
  for (const [tag, name] of muted) {
    action("Unmute " + name, () => { muted.delete(tag); sheet.close(); render(); });
  }
}

function messageOptions(m: Message) {
  if (!m.tag || !snapshot) return;
  const tag = m.tag;
  openSheet("message", m.name);
  append("p", m.body);
  if (tag !== snapshot.player.tag) {
    action("Mute builder", () => { muted.set(tag, m.name); sheet.close(); render(); });
    action("Report to admins", () => { sheet.close(); void send("report", { id: m.id }); });
  }
  if (snapshot.admin) action("Remove message", () => { sheet.close(); void send("remove", { id: m.id }); });
}

let lastChat = "";
function renderChat(messages: Message[]) {
  const key = JSON.stringify(messages);
  if (lastChat === key) return;
  lastChat = key;
  const list = $("messages");
  const scroll = list.scrollHeight - list.scrollTop - list.clientHeight < 20;
  list.replaceChildren();
  if (!messages.length) append("small", "No messages yet. Say hello to the square.", list);
  for (const m of messages) {
    const row = append("div", "", list);
    const mine = m.tag === snapshot!.player.tag;
    const who = append(m.tag && (!mine || snapshot!.admin) ? "button" : "b",
      (m.flagged ? "Reported · " : "") + (mine ? "You" : m.name), row);
    if (who.tagName === "BUTTON") who.onclick = () => messageOptions(m);
    row.append(m.body);
  }
  if (scroll) list.scrollTop = list.scrollHeight;
}

function render() {
  if (!snapshot) return;
  const messages = snapshot.messages.filter(m => !m.tag || !muted.has(m.tag));
  drawSites(snapshot.world);
  drawPlayers(snapshot, bubbles ? messages : []);
  renderOrders();
  renderChat(messages);
  if (sheet.open && sheetView === "skills") showSkills();
  if (sheet.open && sheetView === "people") showPeople();
  if (sheet.open && sheetView === "session" && snapshot.player.play) showSession(true);
}

button("enter").onclick = enter;
welcome.oncancel = e => e.preventDefault();
$("skills").onclick = showSkills;
$("review").onclick = $("session").onclick = () => showSession();
$("online").onclick = showPeople;
$("mute").onclick = chatSettings;
$("close").onclick = () => sheet.close();
sheet.onclose = () => {
  sheetView = null;
  if (!snapshot?.player.play) showLobby();
};
$("run").onclick = () => {
  const play = snapshot?.player.play;
  if (play?.order) void send(play.paused === null ? "pause" : "resume");
  else void send("start", { ...selected });
};
$("stop").onclick = () => { void send("stop"); };
form.onsubmit = e => {
  e.preventDefault();
  if (input.value.trim()) void send("chat", { text: input.value.trim() });
};
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && snapshot?.player.play) void send("sync");
});

setupMap((x, y) => {
  const play = snapshot?.player.play;
  if (!play) return;
  if (play.order) notify("Stop your job to roam freely.");
  else void send("move", { x, y });
});
drawSites(newWorld());
showLobby();

let lastFrame = 0;
function frame(time: number) {
  if (snapshot && time - lastFrame >= 33) {
    const now = Date.now() + delta;
    animate(snapshot, now);
    clock(now);
    lastFrame = time;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
