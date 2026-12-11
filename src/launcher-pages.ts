import type { Session } from "./auth";
import { appStorePath, modulePath, type FeatureModule } from "./modules";
import { escape, page } from "./pages";
import {
  moduleEntry, moduleTileId, themes, wallpapers, type Appearance, type HomeEntry, type Preferences,
} from "./preferences";

type App = Extract<HomeEntry, { kind: "app" }>;

function icon(app: App) {
  return `<span class="app-icon" aria-hidden="true">${escape(app.mark)}</span>`;
}

function tile(entry: HomeEntry, wide = false) {
  const title = escape(entry.title);
  let content: string;
  if (entry.kind === "app") {
    content = `<a class="shortcut" href="${escape(entry.href)}">${icon(entry)}<span>${title}</span></a>`;
  } else if (entry.widget === "clock") {
    content = `<section class="widget clock-widget" aria-label="Clock">
      <time class="clock-time" data-clock>—</time>
      <span class="clock-date" data-date></span>
    </section>`;
  } else {
    content = `<section class="widget calendar-widget" aria-label="Calendar">
      <span class="widget-label" data-month></span>
      <time class="calendar-date" data-calendar-day>—</time>
      <span class="calendar-weekday" data-weekday></span>
    </section>`;
  }
  return `<li class="home-tile" data-tile-id="${escape(entry.id)}" data-kind="${entry.kind}"
    data-wide="${wide}" data-title="${title}">
    <div class="tile-content">${content}</div>
    <button type="button" class="tile-picker-target" aria-label="Select ${title}" aria-pressed="false" hidden></button>
  </li>`;
}

function pickerEntries(kind: HomeEntry["kind"], catalog: readonly HomeEntry[]) {
  return catalog.filter((entry) => entry.kind === kind).map((entry) => `
    <li><button type="button" class="secondary picker-option" data-add-tile="${escape(entry.id)}">
      <span>${escape(entry.title)}</span><span class="picker-plus" aria-hidden="true">+</span>
    </button></li>`).join("");
}

export function home(session: Session, preferences: Preferences, catalog: readonly HomeEntry[]) {
  const byId = new Map(catalog.map((entry) => [entry.id, entry]));
  const tiles = preferences.items.flatMap(({ id, wide }) => {
    const entry = byId.get(id);
    return entry ? [tile(entry, wide)] : [];
  }).join("");
  return page("Home", `
    <section class="launcher" id="home-launcher" data-revision="${preferences.revision}">
      <header class="launcher-header">
        <h1>Home</h1>
        <button type="button" class="launcher-action" id="edit-home" hidden>Edit home</button>
      </header>
      <div id="home-editor" class="home-editor" hidden>
        <div class="editor-toolbar">
          <button type="button" class="launcher-action" id="open-tile-picker">Add apps or widgets</button>
          <div class="editor-actions">
            <button type="button" class="launcher-action" id="cancel-home">Cancel</button>
            <button type="button" class="save-home" id="save-home">Save</button>
          </div>
        </div>
        <p id="reorder-hint">Drag to rearrange, or select an item to move it.</p>
        <div id="tile-actions" class="tile-actions" hidden>
          <strong id="selected-tile"></strong>
          <button type="button" class="launcher-action" data-tile-action="earlier">Move earlier</button>
          <button type="button" class="launcher-action" data-tile-action="later">Move later</button>
          <button type="button" class="launcher-action" data-tile-action="resize">Resize widget</button>
          <button type="button" class="launcher-action" data-tile-action="remove">Remove</button>
        </div>
      </div>
      <p class="home-status" id="home-status" role="status"></p>
      <p class="empty-home" id="empty-home"${tiles ? " hidden" : ""}>Home is empty. Add apps or widgets in Edit home.</p>
      <ul class="launcher-grid" id="home-grid" aria-label="Home apps and widgets">${tiles}</ul>
      <div class="launcher-dock">
        <a href="/dashboard" class="dock-link"><span class="apps-icon" aria-hidden="true"></span>All apps</a>
      </div>
    </section>
    <dialog id="tile-picker" aria-labelledby="picker-title">
      <div class="picker-header">
        <h2 id="picker-title">Add to Home</h2>
        <form method="dialog"><button class="secondary" type="submit">Close</button></form>
      </div>
      <h3>Widgets</h3>
      <ul class="picker-list">${pickerEntries("widget", catalog)}</ul>
      <h3>Apps</h3>
      ${catalog.some((entry) => entry.kind === "app")
        ? `<ul class="picker-list">${pickerEntries("app", catalog)}</ul>`
        : "<p>App shortcuts appear here when an administrator grants access.</p>"}
    </dialog>
    ${catalog.map((entry) => `<template data-tile-template="${escape(entry.id)}">${tile(entry)}</template>`).join("")}
  `, { session, path: "/", appearance: preferences });
}

function appList(modules: readonly FeatureModule[], store: boolean) {
  if (modules.length === 0) return "<p>Ask an administrator to grant access to apps.</p>";
  return `<ul class="module-list" aria-label="Available apps">
    ${modules.map((module) => {
      const app = moduleEntry(module);
      return `<li><a class="module-card" href="${escape(store ? appStorePath(module) : app.href)}">
        ${icon(app)}<span><strong>${escape(app.title)}</strong>
          ${store ? "" : `<small>${escape(app.description)}</small>`}</span>
        <span aria-hidden="true" class="card-arrow">${store ? "›" : "↗"}</span>
      </a></li>`;
    }).join("")}
  </ul>`;
}

export function dashboard(session: Session, appearance: Appearance, apps: readonly FeatureModule[]) {
  return page("Dashboard", `<h1>Dashboard</h1>${appList(apps, false)}`,
  { session, path: "/dashboard", appearance });
}

export function appStore(session: Session, appearance: Appearance, apps: readonly FeatureModule[]) {
  return page("App store", `<h1>App store</h1>${appList(apps, true)}`,
    { session, path: "/app-store", appearance });
}

export function appDetails(
  session: Session, preferences: Preferences, module: FeatureModule, notice = "", status = 200,
) {
  const app = moduleEntry(module);
  const pinned = preferences.items.some(({ id }) => id === moduleTileId(module));
  return page(module.title, `
    <a class="back-link" href="/app-store">← App store</a>
    <section class="panel app-details">
      <header class="app-heading">${icon(app)}<h1>${escape(app.title)}</h1></header>
      <p>${escape(app.description)}</p>
      ${notice ? `<p class="saved-status" role="status">${escape(notice)}</p>` : ""}
      <div class="app-actions">
        <a class="action" href="${escape(modulePath(module))}">Launch app</a>
        <form method="post" action="${escape(appStorePath(module))}">
          <button type="submit" class="secondary" name="shortcut" value="${pinned ? "remove" : "add"}">
            ${pinned ? "Remove from Home" : "Add to Home"}
          </button>
        </form>
      </div>
    </section>
  `, { session, path: "/app-store", appearance: preferences, status });
}

export function settings(session: Session, appearance: Appearance, saved: boolean) {
  return page("Settings", `
    <h1>Settings</h1>
    ${saved ? '<p class="saved-status" role="status">Appearance saved.</p>' : ""}
    <form method="post" action="/settings" id="appearance-settings">
      <fieldset class="panel appearance-panel">
        <legend>Theme</legend>
        <div class="appearance-options">
          ${themes.map(({ value, label }) => `<label class="appearance-option">
            <input type="radio" name="theme" value="${value}"${appearance.theme === value ? " checked" : ""}>
            <span class="theme-swatch" data-swatch="${value}" aria-hidden="true"></span>
            <span>${label}</span>
          </label>`).join("")}
        </div>
      </fieldset>
      <fieldset class="panel appearance-panel">
        <legend>Home wallpaper</legend>
        <div class="appearance-options">
          ${wallpapers.map(({ value, label }) => `<label class="appearance-option">
            <input type="radio" name="wallpaper" value="${value}"${appearance.wallpaper === value ? " checked" : ""}>
            <span class="wallpaper-swatch" data-wallpaper="${value}" aria-hidden="true"></span>
            <span>${label}</span>
          </label>`).join("")}
        </div>
      </fieldset>
      <button type="submit">Save appearance</button>
    </form>
  `, { session, path: "/settings", appearance });
}
