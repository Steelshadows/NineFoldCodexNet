import type { Role } from "./auth";
import { modulePath, visibleModules } from "./modules";

export const themes = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const;

export const wallpapers = [
  { value: "lagoon", label: "Lagoon" },
  { value: "twilight", label: "Twilight" },
  { value: "sand", label: "Sandstone" },
] as const;

export interface Appearance {
  theme: (typeof themes)[number]["value"];
  wallpaper: (typeof wallpapers)[number]["value"];
}

export interface HomeTile {
  id: string;
  wide: boolean;
}

export interface Preferences extends Appearance {
  items: HomeTile[];
  revision: number;
}

export type HomeEntry =
  | {
    id: string;
    title: string;
    kind: "app";
    href: string;
    icon: "app" | "store" | "settings";
    mark: string;
    description?: string;
  }
  | { id: string; title: string; kind: "widget"; widget: "clock" | "calendar" };

export const defaultAppearance: Appearance = { theme: "system", wallpaper: "lagoon" };

const defaultTiles: readonly HomeTile[] = [
  { id: "clock", wide: true },
  { id: "module:hello-world", wide: false },
  { id: "app-store", wide: false },
  { id: "settings", wide: false },
];

export function homeCatalog(role: Role): HomeEntry[] {
  return [
    { id: "clock", title: "Clock", kind: "widget", widget: "clock" },
    { id: "calendar", title: "Calendar", kind: "widget", widget: "calendar" },
    ...visibleModules(role).map((module): HomeEntry => ({
      id: `module:${module.key}`,
      title: module.title,
      kind: "app",
      href: modulePath(module),
      icon: "app",
      mark: module.title.split(/\s+/).slice(0, 2).map((word) => word[0]).join(""),
      description: module.description,
    })),
    { id: "app-store", title: "App store", kind: "app", href: "/app-store", icon: "store", mark: "+" },
    { id: "settings", title: "Settings", kind: "app", href: "/settings", icon: "settings", mark: "⚙︎" },
  ];
}

function availableTiles(items: unknown, catalog: readonly HomeEntry[]): HomeTile[] {
  if (!Array.isArray(items)) return [];
  const unused = new Map(catalog.map((entry) => [entry.id, entry]));
  const tiles: HomeTile[] = [];
  for (const tile of items) {
    if (!tile || typeof tile.id !== "string" || typeof tile.wide !== "boolean") continue;
    const entry = unused.get(tile.id);
    if (!entry || (tile.wide && entry.kind !== "widget")) continue;
    tiles.push({ id: entry.id, wide: tile.wide });
    unused.delete(entry.id);
  }
  return tiles;
}

export async function getPreferences(db: D1Database, userId: string, catalog: readonly HomeEntry[]) {
  const row = await db.prepare(`
    SELECT theme, wallpaper, home_items, home_revision FROM user_preferences WHERE user_id = ?
  `).bind(userId).first<Appearance & { home_items: string | null; home_revision: number }>();
  const preferences: Preferences = {
    theme: row?.theme ?? defaultAppearance.theme,
    wallpaper: row?.wallpaper ?? defaultAppearance.wallpaper,
    items: availableTiles(row?.home_items == null ? defaultTiles : JSON.parse(row.home_items), catalog),
    revision: row?.home_revision ?? 0,
  };
  return preferences;
}

export function parseAppearance(form: FormData): Appearance | null {
  const theme = themes.find(({ value }) => value === form.get("theme"));
  const wallpaper = wallpapers.find(({ value }) => value === form.get("wallpaper"));
  return theme && wallpaper ? { theme: theme.value, wallpaper: wallpaper.value } : null;
}

export async function saveAppearance(db: D1Database, userId: string, appearance: Appearance) {
  await db.prepare(`
    INSERT INTO user_preferences (user_id, theme, wallpaper) VALUES (?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET theme = excluded.theme, wallpaper = excluded.wallpaper
  `).bind(userId, appearance.theme, appearance.wallpaper).run();
}

export function parseHomeLayout(data: Record<string, unknown>, catalog: readonly HomeEntry[]) {
  const { items, revision } = data;
  if (!Array.isArray(items) || items.length > catalog.length ||
      typeof revision !== "number" || !Number.isSafeInteger(revision) ||
      revision < 0 || revision >= Number.MAX_SAFE_INTEGER) return null;
  const tiles = availableTiles(items, catalog);
  return tiles.length === items.length ? { items: tiles, revision } : null;
}

export async function saveHomeLayout(
  db: D1Database, userId: string, items: HomeTile[], revision: number,
) {
  // A stale edit from another device should never overwrite a more recent Home layout.
  const result = await db.prepare(`
    INSERT INTO user_preferences (user_id, home_items, home_revision)
    SELECT ?, ?, ? + 1
    WHERE ? = 0 OR EXISTS (SELECT 1 FROM user_preferences WHERE user_id = ?)
    ON CONFLICT(user_id) DO UPDATE SET
      home_items = excluded.home_items, home_revision = excluded.home_revision
    WHERE user_preferences.home_revision = ?
  `).bind(userId, JSON.stringify(items), revision, revision, userId, revision).run();
  return result.meta.changes === 1;
}
