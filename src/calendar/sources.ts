import { isoBase64URL } from "@simplewebauthn/server/helpers";

export type CalendarSource = { kind: "all" | "native" | "google" } | { kind: "import"; id: string };
export interface CalendarSourceOption {
  value: string;
  label: string;
  source: CalendarSource;
}

export const allSources: CalendarSourceOption = { value: "", label: "All calendars", source: { kind: "all" } };
const nativeSource: CalendarSourceOption = { value: "ninefold", label: "NineFold calendar", source: { kind: "native" } };
const googleSources: CalendarSourceOption = { value: "google", label: "All Google calendars", source: { kind: "google" } };

export function sourceFilter(request: Request) {
  const value = new URL(request.url).searchParams.get("source") ?? "";
  return /^(ninefold|google|g-[A-Za-z0-9_-]{43})$/.test(value) ? value : "";
}

export async function listCalendarSources(db: D1Database, owner: string): Promise<CalendarSourceOption[]> {
  const rows = await db.prepare(`
    SELECT google_calendar_id AS id, COALESCE(MAX(google_calendar_name), 'Imported calendar') AS name
    FROM calendar_events
    WHERE owner_id = ? AND google_calendar_id IS NOT NULL
    GROUP BY google_calendar_id
    ORDER BY name COLLATE NOCASE, id
  `).bind(owner).all<{ id: string; name: string }>();
  const labels = new Map<string, number>();
  const encoder = new TextEncoder();
  const imports = await Promise.all(rows.results.map(async ({ id, name }) => {
    const index = (labels.get(name) ?? 0) + 1;
    labels.set(name, index);
    const digest = await crypto.subtle.digest("SHA-256", encoder.encode(id));
    const value = `g-${isoBase64URL.fromBuffer(new Uint8Array(digest))}`;
    return {
      value, label: `Google · ${name}${index > 1 ? ` (${index})` : ""}`,
      source: { kind: "import", id } as const,
    };
  }));
  return imports.length ? [allSources, nativeSource, googleSources, ...imports] : [allSources, nativeSource];
}

export function includesNineFold(source: CalendarSource) {
  return source.kind === "all" || source.kind === "native";
}

export function sourcePredicate(source: CalendarSource) {
  switch (source.kind) {
    case "native": return { sql: "google_calendar_id IS NULL", values: [] };
    case "google": return { sql: "google_calendar_id IS NOT NULL", values: [] };
    case "import": return { sql: "google_calendar_id = ?", values: [source.id] };
    default: return { sql: "1", values: [] };
  }
}
