import { configureHomeGroups, groupApps } from "./home-groups-browser";
import { configureLists } from "./lists/browser";
import { configureSpoonPlanner } from "./spoon-planner/browser";

const menu = document.querySelector<HTMLDetailsElement>(".folding-menu");

if (menu) {
  document.addEventListener("click", (event) => {
    if (menu.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !menu.open) return;
    menu.open = false;
    menu.querySelector("summary")?.focus();
  });
}

const settingsForm = document.querySelector<HTMLFormElement>("#appearance-settings");
if (settingsForm) {
  settingsForm.addEventListener("change", (event) => {
    const input = event.target;
    if (input instanceof HTMLInputElement && input.name === "theme") {
      document.documentElement.dataset.theme = input.value;
    }
  });
}

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const dateFormat = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" });
const monthFormat = new Intl.DateTimeFormat(undefined, { month: "long" });
const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: "long" });

const notificationTimes = document.querySelectorAll<HTMLTimeElement>("[data-notification-time]");
if (notificationTimes.length) {
  const sentFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
  for (const time of notificationTimes) time.textContent = sentFormat.format(new Date(time.dateTime));
}

const calendarView = document.querySelector<HTMLElement>("[data-calendar-time-zone]");
if (calendarView) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const cookie = `ninefold-time-zone=${encodeURIComponent(zone)}`;
  const isSet = () => document.cookie.split(/;\s*/).includes(cookie);
  if (zone && zone !== calendarView.dataset.calendarTimeZone && !isSet()) {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${cookie}; Path=/modules; Max-Age=31536000; SameSite=Lax${secure}`;
    if (isSet()) location.reload();
  }
}

configureSpoonPlanner();
configureLists();

const importStep = document.querySelector<HTMLFormElement>("form[data-google-import-advance]");
if (importStep) {
  const timer = window.setTimeout(() => importStep.requestSubmit(), 350);
  importStep.addEventListener("submit", () => window.clearTimeout(timer), { once: true });
  document.querySelector("form[data-google-import-stop]")
    ?.addEventListener("submit", () => window.clearTimeout(timer), { once: true });
}

function updateWidgets(grid: HTMLElement) {
  const date = new Date();
  for (const clock of grid.querySelectorAll<HTMLTimeElement>("[data-clock]")) {
    clock.textContent = timeFormat.format(date);
    clock.dateTime = date.toISOString();
  }
  for (const day of grid.querySelectorAll<HTMLTimeElement>("[data-calendar-day]")) {
    day.textContent = String(date.getDate());
    day.dateTime = date.toISOString();
  }
  for (const label of grid.querySelectorAll("[data-date]")) label.textContent = dateFormat.format(date);
  for (const label of grid.querySelectorAll("[data-month]")) label.textContent = monthFormat.format(date);
  for (const label of grid.querySelectorAll("[data-weekday]")) label.textContent = weekdayFormat.format(date);
}

function configureHome(launcher: HTMLElement) {
  const grid = launcher.querySelector<HTMLUListElement>("#home-grid")!;
  const editor = launcher.querySelector<HTMLElement>("#home-editor")!;
  const edit = launcher.querySelector<HTMLButtonElement>("#edit-home")!;
  const save = launcher.querySelector<HTMLButtonElement>("#save-home")!;
  const add = launcher.querySelector<HTMLButtonElement>("#open-tile-picker")!;
  const actions = launcher.querySelector<HTMLElement>("#tile-actions")!;
  const selection = launcher.querySelector<HTMLElement>("#selected-tile")!;
  const empty = launcher.querySelector<HTMLElement>("#empty-home")!;
  const status = launcher.querySelector<HTMLElement>("#home-status")!;
  const picker = document.querySelector<HTMLDialogElement>("#tile-picker")!;
  const templates = new Map(Array.from(document.querySelectorAll<HTMLTemplateElement>("[data-tile-template]"))
    .map((template) => [template.dataset.tileTemplate, template]));
  let editing = false;
  let saving = false;
  let suppressHeldClick = false;
  let selected: HTMLElement | null = null;
  let snapshot = Array.from(grid.children, (node) => node.cloneNode(true));
  let held: { timer: number; x: number; y: number } | null = null;
  let drag: { tile: HTMLElement; id: number; x: number; y: number; target: HTMLElement | null } | null = null;

  function cloneTile(id: string) {
    const template = templates.get(id);
    return template ? template.content.firstElementChild!.cloneNode(true) as HTMLElement : null;
  }

  const groups = configureHomeGroups(grid, cloneTile, (group) => {
    selected = group;
    refresh();
    group.querySelector<HTMLButtonElement>(".tile-picker-target")?.focus();
  });

  function tileAt(target: EventTarget | null) {
    return target instanceof Element ? target.closest<HTMLElement>("[data-tile-id]") : null;
  }

  function refresh() {
    editor.hidden = !editing;
    edit.hidden = editing;
    empty.hidden = grid.children.length > 0;
    for (const tile of grid.querySelectorAll<HTMLElement>("[data-tile-id]")) {
      const touchTarget = tile.querySelector<HTMLButtonElement>(".tile-picker-target")!;
      const chosen = editing && tile === selected;
      tile.querySelector<HTMLElement>(".tile-content")!.inert = editing;
      tile.classList.toggle("selected-tile", chosen);
      touchTarget.hidden = !editing;
      touchTarget.setAttribute("aria-pressed", String(chosen));
    }
    const current = editing ? selected : null;
    actions.hidden = !current;
    if (current) {
      selection.textContent = current.dataset.title ?? "";
      actions.querySelector<HTMLButtonElement>('[data-tile-action="earlier"]')!.disabled = !current.previousElementSibling;
      actions.querySelector<HTMLButtonElement>('[data-tile-action="later"]')!.disabled = !current.nextElementSibling;
      const resize = actions.querySelector<HTMLButtonElement>('[data-tile-action="resize"]')!;
      resize.hidden = current.dataset.kind !== "widget";
      resize.textContent = current.dataset.wide === "true" ? "Make compact" : "Make wide";
      const group = current.dataset.kind === "group";
      actions.querySelector<HTMLButtonElement>('[data-tile-action="group"]')!.hidden = !group;
      actions.querySelector<HTMLButtonElement>('[data-tile-action="remove"]')!.textContent = group ? "Ungroup" : "Remove";
    }
  }

  function beginEdit(tile: HTMLElement | null = null) {
    if (editing) return;
    editing = true;
    selected = tile;
    status.textContent = "";
    refresh();
    (tile?.querySelector<HTMLButtonElement>(".tile-picker-target") ?? add).focus();
  }

  function endEdit() {
    editing = false;
    selected = null;
    refresh();
    edit.focus();
  }

  edit.addEventListener("click", () => beginEdit());
  launcher.querySelector("#new-home-group")!.addEventListener("click", () => groups.edit(null));
  launcher.querySelector("#cancel-home")!.addEventListener("click", () => {
    grid.replaceChildren(...snapshot.map((node) => node.cloneNode(true)));
    updateWidgets(grid);
    status.textContent = "";
    endEdit();
  });

  add.addEventListener("click", () => {
    const present = new Set(Array.from(grid.querySelectorAll<HTMLElement>("[data-tile-id]")).flatMap((tile) =>
      tile.dataset.kind === "group" ? groupApps(tile) : [tile.dataset.tileId]));
    for (const option of picker.querySelectorAll<HTMLButtonElement>("[data-add-tile]")) {
      const added = present.has(option.dataset.addTile);
      option.disabled = added;
      option.querySelector(".picker-plus")!.textContent = added ? "Added" : "+";
    }
    picker.showModal();
  });

  picker.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-add-tile]") : null;
    if (!button || button.disabled) return;
    const tile = cloneTile(button.dataset.addTile ?? "");
    if (!tile) return;
    grid.appendChild(tile);
    selected = tile;
    picker.close();
    updateWidgets(grid);
    refresh();
    tile.querySelector<HTMLButtonElement>(".tile-picker-target")?.focus();
  });

  actions.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-tile-action]") : null;
    if (!selected || !button || button.disabled) return;
    switch (button.dataset.tileAction) {
      case "earlier": {
        const previous = selected.previousElementSibling;
        if (previous) grid.insertBefore(selected, previous);
        break;
      }
      case "later": {
        const next = selected.nextElementSibling;
        if (next) grid.insertBefore(selected, next.nextSibling);
        break;
      }
      case "resize":
        selected.dataset.wide = String(selected.dataset.wide !== "true");
        break;
      case "group":
        groups.edit(selected);
        break;
      case "remove":
        if (selected.dataset.kind === "group") groups.ungroup(selected);
        else selected.remove();
        selected = null;
        add.focus();
        break;
    }
    refresh();
    if (button.disabled) selected?.querySelector<HTMLButtonElement>(".tile-picker-target")?.focus();
  });

  grid.addEventListener("click", (event) => {
    const tile = tileAt(event.target);
    if (!tile) return;
    if (!editing) {
      if (tile.dataset.kind === "group") groups.open(tile);
      return;
    }
    event.preventDefault();
    selected = tile;
    refresh();
  });

  function cancelHold() {
    if (held) window.clearTimeout(held.timer);
    held = null;
  }

  function editFromHold(tile: HTMLElement) {
    // The edit toolbar can move under a held finger before the browser dispatches its click.
    suppressHeldClick = true;
    beginEdit(tile);
  }

  document.addEventListener("pointerdown", () => { suppressHeldClick = false; }, { capture: true });
  document.addEventListener("click", (event) => {
    if (!suppressHeldClick || event.detail === 0) return;
    suppressHeldClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true });

  grid.addEventListener("contextmenu", (event) => {
    const tile = tileAt(event.target);
    if (!tile) return;
    event.preventDefault();
    cancelHold();
    if (!editing) editFromHold(tile);
  });

  grid.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0 || saving) return;
    const tile = tileAt(event.target);
    if (!tile) return;
    if (!editing) {
      held = {
        x: event.clientX,
        y: event.clientY,
        timer: window.setTimeout(() => {
          held = null;
          editFromHold(tile);
        }, 500),
      };
      return;
    }
    if (!(event.target instanceof HTMLButtonElement)) return;
    event.target.setPointerCapture(event.pointerId);
    drag = { tile, id: event.pointerId, x: event.clientX, y: event.clientY, target: null };
  });

  grid.addEventListener("pointermove", (event) => {
    if (held && Math.hypot(event.clientX - held.x, event.clientY - held.y) > 10) cancelHold();
    if (!drag || drag.id !== event.pointerId ||
        Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 8) return;
    drag.tile.classList.add("dragging-tile");
    const target = tileAt(document.elementFromPoint(event.clientX, event.clientY));
    const destination = target && grid.contains(target) && target !== drag.tile ? target : null;
    drag.target?.classList.remove("drop-target");
    drag.target = destination;
    destination?.classList.add("drop-target");
  });

  function finishDrag(event: PointerEvent, drop = false) {
    cancelHold();
    if (!drag || drag.id !== event.pointerId) return;
    const { tile, target } = drag;
    drag = null;
    tile.classList.remove("dragging-tile");
    target?.classList.remove("drop-target");
    if (drop && target) {
      const tiles = Array.from(grid.children);
      grid.insertBefore(tile, tiles.indexOf(tile) < tiles.indexOf(target) ? target.nextSibling : target);
      selected = tile;
      refresh();
    }
  }

  grid.addEventListener("pointerup", (event) => finishDrag(event, true));
  grid.addEventListener("pointercancel", (event) => finishDrag(event));
  grid.addEventListener("lostpointercapture", (event) => finishDrag(event));
  grid.addEventListener("pointerleave", cancelHold);

  save.addEventListener("click", async () => {
    saving = true;
    editor.inert = true;
    grid.inert = true;
    status.textContent = "Saving Home…";
    try {
      const items = Array.from(grid.querySelectorAll<HTMLElement>("[data-tile-id]"), (tile) => (
        tile.dataset.kind === "group"
          ? { id: tile.dataset.tileId, kind: "group", name: tile.dataset.title, apps: groupApps(tile) }
          : { id: tile.dataset.tileId, wide: tile.dataset.wide === "true" }
      ));
      const response = await fetch("/preferences/home", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items, revision: Number(launcher.dataset.revision) }),
      });
      const result = await response.json() as { revision?: number; error?: string };
      if (!response.ok || result.revision === undefined) {
        throw new Error(result.error ?? "Home could not be saved.");
      }
      launcher.dataset.revision = String(result.revision);
      endEdit();
      snapshot = Array.from(grid.children, (node) => node.cloneNode(true));
      status.textContent = "Home saved.";
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : "Home could not be saved.";
    } finally {
      saving = false;
      editor.inert = false;
      grid.inert = false;
    }
  });

  refresh();
  updateWidgets(grid);
  window.setInterval(() => updateWidgets(grid), 1000);
}

const home = document.querySelector<HTMLElement>("#home-launcher");
if (home) configureHome(home);
