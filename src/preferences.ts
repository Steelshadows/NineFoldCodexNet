import { modulePath, type FeatureModule } from "./modules";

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

export interface HomeGroup {
  id: string;
  kind: "group";
  name: string;
  apps: string[];
}

interface HomeShortcut {
  id: string;
  wide: boolean;
  kind?: undefined;
}

export type HomeTile = HomeShortcut | HomeGroup;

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
    mark: string;
    description: string;
  }
  | { id: string; title: string; kind: "widget"; widget: "clock" | "calendar" };

export const defaultAppearance: Appearance = { theme: "system", wallpaper: "lagoon" };
export const homeGroupNameLength = 40;
const homeGroupId = /^group:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

const defaultTiles: readonly HomeTile[] = [
  { id: "clock", wide: true },
  { id: "module:hello-world", wide: false },
];

export function moduleTileId(module: FeatureModule) {
  return `module:${module.key}`;
}

export function moduleEntry(module: FeatureModule): Extract<HomeEntry, { kind: "app" }> {
  return {
    id: moduleTileId(module),
    title: module.title,
    kind: "app",
    href: modulePath(module),
    mark: module.title.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join(""),
    description: module.description,
  };
}

export function homeCatalog(apps: readonly FeatureModule[]): HomeEntry[] {
  return [
    { id: "clock", title: "Clock", kind: "widget", widget: "clock" },
    { id: "calendar", title: "Calendar", kind: "widget", widget: "calendar" },
    ...apps.map(moduleEntry),
  ];
}

export function homeHasApp(items: readonly HomeTile[], id: string) {
  return items.some((tile) => tile.kind === "group" ? tile.apps.includes(id) : tile.id === id);
}

export function removeHomeApp(items: readonly HomeTile[], id: string) {
  return items.filter((tile) => tile.id !== id).map((tile) => tile.kind === "group"
    ? { ...tile, apps: tile.apps.filter((app) => app !== id) }
    : tile);
}

function availableTiles(items: unknown, catalog: readonly HomeEntry[]) {
  const tiles: HomeTile[] = [];
  if (!Array.isArray(items)) return { tiles, complete: false };
  const unused = new Map(catalog.map((entry) => [entry.id, entry]));
  const groupIds = new Set<string>();
  let validMembers = true;
  for (const item of items as unknown[]) {
    if (!item || typeof item !== "object") continue;
    const tile = item as Record<string, unknown>;
    const id = tile.id;
    if (typeof id !== "string") continue;
    if (tile.kind === "group") {
      const name = typeof tile.name === "string" ? tile.name.trim() : "";
      if (!homeGroupId.test(id) || groupIds.has(id) || !name ||
          name.length > homeGroupNameLength || !Array.isArray(tile.apps)) continue;
      const apps: string[] = [];
      for (const app of tile.apps as unknown[]) {
        if (typeof app !== "string" || unused.get(app)?.kind !== "app") continue;
        apps.push(app);
        unused.delete(app);
      }
      if (apps.length !== tile.apps.length) validMembers = false;
      tiles.push({ id, kind: "group", name, apps });
      groupIds.add(id);
      continue;
    }

    const entry = unused.get(id);
    if (tile.kind !== undefined || !entry || typeof tile.wide !== "boolean" ||
        (tile.wide && entry.kind !== "widget")) continue;
    tiles.push({ id, wide: tile.wide });
    unused.delete(id);
  }
  return { tiles, complete: validMembers && tiles.length === items.length };
}

export async function getAppearance(db: D1Database, userId: string) {
  return await db.prepare("SELECT theme, wallpaper FROM user_preferences WHERE user_id = ?")
    .bind(userId).first<Appearance>() ?? defaultAppearance;
}

export async function getPreferences(db: D1Database, userId: string, catalog: readonly HomeEntry[]) {
  const row = await db.prepare(`
    SELECT theme, wallpaper, home_items, home_revision FROM user_preferences WHERE user_id = ?
  `).bind(userId).first<Appearance & { home_items: string | null; home_revision: number }>();
  const preferences: Preferences = {
    theme: row?.theme ?? defaultAppearance.theme,
    wallpaper: row?.wallpaper ?? defaultAppearance.wallpaper,
    items: availableTiles(row?.home_items == null ? defaultTiles : JSON.parse(row.home_items), catalog).tiles,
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
  if (typeof revision !== "number" || !Number.isSafeInteger(revision) ||
      revision < 0 || revision >= Number.MAX_SAFE_INTEGER) return null;
  const { tiles, complete } = availableTiles(items, catalog);
  return complete ? { items: tiles, revision } : null;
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
