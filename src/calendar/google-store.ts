import type { GoogleCalendar, GoogleCancellation, GoogleEvent } from "./google-api";

export interface GoogleImportStore {
  db: D1Database;
  owner: string;
  sessionHash: string;
}

export interface GoogleImportRun {
  id: string;
  step: string;
  stage: "authorizing" | "exchanging" | "selecting" | "running" | "complete";
  stateHash: string | null;
  verifier: string | null;
  accessToken: string | null;
  viewDay: string;
  calendars: GoogleCalendar[];
  listPage: string | null;
  firstDay: string | null;
  lastDay: string | null;
  timeZone: string | null;
  calendarIndex: number;
  eventsPage: string | null;
  added: number;
  updated: number;
  skipped: number;
  cancelled: number;
}

const currentRun = `
  run.owner_id = ? AND run.session_hash = ? AND run.id = ? AND run.step = ?
  AND run.expires_at > unixepoch()
  AND EXISTS (
    SELECT 1 FROM sessions s JOIN users u ON u.id = s.user_id
    JOIN account_app_access grants ON grants.account_id = u.id AND grants.app_key = 'calendar'
    WHERE s.token_hash = run.session_hash AND u.id = run.owner_id AND s.expires_at > unixepoch() AND u.active = 1
  )
`;

function runKey(store: GoogleImportStore, run: GoogleImportRun) {
  return [store.owner, store.sessionHash, run.id, run.step];
}

export async function getGoogleImport(store: GoogleImportStore): Promise<GoogleImportRun | null> {
  const row = await store.db.prepare(`
    SELECT id, step, stage, state_hash AS stateHash, verifier, access_token AS accessToken,
      view_day AS viewDay, calendars, list_page AS listPage, first_day AS firstDay, last_day AS lastDay,
      time_zone AS timeZone, calendar_index AS calendarIndex, events_page AS eventsPage,
      added, updated, skipped, cancelled
    FROM google_calendar_imports WHERE owner_id = ? AND session_hash = ? AND expires_at > unixepoch()
  `).bind(store.owner, store.sessionHash).first<Omit<GoogleImportRun, "calendars"> & { calendars: string }>();
  return row ? { ...row, calendars: JSON.parse(row.calendars) as GoogleCalendar[] } : null;
}

export async function createGoogleImport(
  store: GoogleImportStore, attempt: { id: string; stateHash: string; verifier: string; viewDay: string },
) {
  await store.db.prepare(`
    INSERT INTO google_calendar_imports (owner_id, session_hash, id, step, stage, expires_at, state_hash, verifier, view_day)
    VALUES (?, ?, ?, ?, 'authorizing', unixepoch() + 600, ?, ?, ?)
    ON CONFLICT(owner_id) DO UPDATE SET
      session_hash = excluded.session_hash, id = excluded.id, step = excluded.step, stage = excluded.stage,
      expires_at = excluded.expires_at, state_hash = excluded.state_hash, verifier = excluded.verifier,
      view_day = excluded.view_day, access_token = NULL, calendars = '[]', list_page = NULL,
      first_day = NULL, last_day = NULL, time_zone = NULL, calendar_index = 0, events_page = NULL,
      added = 0, updated = 0, skipped = 0, cancelled = 0
  `).bind(store.owner, store.sessionHash, attempt.id, crypto.randomUUID(), attempt.stateHash, attempt.verifier, attempt.viewDay).run();
}

export async function claimGoogleCallback(store: GoogleImportStore, run: GoogleImportRun, stateHash: string) {
  const result = await store.db.prepare(`
    UPDATE google_calendar_imports AS run SET stage = 'exchanging', state_hash = NULL, verifier = NULL
    WHERE ${currentRun} AND stage = 'authorizing' AND state_hash = ?
  `).bind(...runKey(store, run), stateHash).run();
  return result.meta.changes === 1;
}

export async function saveGoogleConnection(
  store: GoogleImportStore, run: GoogleImportRun,
  connection: { accessToken: string; expiresAt: number; calendars: GoogleCalendar[]; next: string | null },
) {
  const result = await store.db.prepare(`
    UPDATE google_calendar_imports AS run SET stage = 'selecting', step = ?, access_token = ?,
      expires_at = ?, calendars = ?, list_page = ?
    WHERE ${currentRun} AND stage = 'exchanging'
  `).bind(crypto.randomUUID(), connection.accessToken, connection.expiresAt, JSON.stringify(connection.calendars), connection.next,
    ...runKey(store, run)).run();
  return result.meta.changes === 1;
}

export async function saveGoogleCalendarPage(
  store: GoogleImportStore, run: GoogleImportRun, calendars: GoogleCalendar[], next: string | null,
) {
  const step = crypto.randomUUID();
  const result = await store.db.prepare(`
    UPDATE google_calendar_imports AS run SET step = ?, calendars = ?, list_page = ?
    WHERE ${currentRun} AND stage = 'selecting'
  `).bind(step, JSON.stringify(calendars), next, ...runKey(store, run)).run();
  return result.meta.changes === 1 ? { ...run, step, calendars, listPage: next } : null;
}

export async function saveGoogleSelection(
  store: GoogleImportStore, run: GoogleImportRun, selection: {
    calendars: GoogleCalendar[]; firstDay: string; lastDay: string; timeZone: string;
  },
) {
  const result = await store.db.prepare(`
    UPDATE google_calendar_imports AS run SET stage = 'running', step = ?, calendars = ?, list_page = NULL,
      first_day = ?, last_day = ?, time_zone = ?
    WHERE ${currentRun} AND stage = 'selecting'
  `).bind(crypto.randomUUID(), JSON.stringify(selection.calendars), selection.firstDay, selection.lastDay, selection.timeZone,
    ...runKey(store, run)).run();
  return result.meta.changes === 1;
}

export async function stopGoogleImport(store: GoogleImportStore, id: string, step: string | null = null) {
  await store.db.prepare(`
    DELETE FROM google_calendar_imports WHERE owner_id = ? AND session_hash = ? AND id = ? AND (? IS NULL OR step = ?)
  `).bind(store.owner, store.sessionHash, id, step, step).run();
}

export async function clearExpiredGoogleImports(db: D1Database) {
  await db.prepare("DELETE FROM google_calendar_imports WHERE expires_at <= unixepoch()").run();
}

const incomingEvents = `
  incoming AS (SELECT
    json_extract(value, '$.providerId') AS provider_id, json_extract(value, '$.updatedAt') AS updated_at,
    json_extract(value, '$.id') AS id, json_extract(value, '$.title') AS title,
    json_extract(value, '$.location') AS location, json_extract(value, '$.description') AS description,
    json_extract(value, '$.startDay') AS start_day, json_extract(value, '$.endDay') AS end_day,
    json_extract(value, '$.startAt') AS start_at, json_extract(value, '$.endAt') AS end_at,
    json_extract(value, '$.timeZone') AS time_zone, json_extract(value, '$.recurringId') AS recurring_id,
    json_extract(value, '$.originalStart') AS original_start
  FROM json_each(?))
`;

const cancelledEvents = `
  tombstones AS (SELECT
    json_extract(value, '$.providerId') AS provider_id, json_extract(value, '$.updatedAt') AS updated_at
  FROM json_each(?))
`;

// Google can return a tombstone without an update timestamp or with the ID of an entire series.
const matchingCancellation = `
  (tombstones.provider_id = event.google_event_id OR tombstones.provider_id = event.google_recurring_event_id)
  AND (tombstones.updated_at > event.google_updated_at OR
    (event.google_cancelled = 0 AND (tombstones.updated_at IS NULL OR tombstones.updated_at >= event.google_updated_at)))
`;

export async function commitGoogleEventPage(
  store: GoogleImportStore, run: GoogleImportRun, calendar: GoogleCalendar,
  page: { events: GoogleEvent[]; cancellations: GoogleCancellation[]; skipped: number; next: string | null },
) {
  const { db, owner } = store;
  const nextStep = crypto.randomUUID();
  const lock = [run.id, nextStep];
  const claimed = "EXISTS (SELECT 1 FROM google_calendar_imports WHERE id = ? AND step = ?)";
  const events = JSON.stringify(page.events.map((event) => ({ ...event, id: crypto.randomUUID() })));
  const tombstones = JSON.stringify(page.cancellations);
  const index = run.calendarIndex + (page.next ? 0 : 1);
  const complete = index >= run.calendars.length ? 1 : 0;
  const result = await db.batch([
    // Authorize once at the start of this D1 transaction. Only the request holding the new step can write this page.
    db.prepare(`UPDATE google_calendar_imports AS run SET step = ? WHERE ${currentRun} AND stage = 'running'`)
      .bind(nextStep, ...runKey(store, run)),
    db.prepare(`
      WITH ${incomingEvents}, ${cancelledEvents}
      UPDATE google_calendar_imports AS run SET skipped = skipped + ?
        + (SELECT COUNT(*) FROM incoming WHERE EXISTS (
          SELECT 1 FROM calendar_events event WHERE event.owner_id = run.owner_id AND event.google_calendar_id = ?
            AND event.google_event_id = incoming.provider_id AND event.google_updated_at >= incoming.updated_at
        ))
        + (SELECT COUNT(*) FROM tombstones WHERE NOT EXISTS (
          SELECT 1 FROM calendar_events event WHERE event.owner_id = run.owner_id AND event.google_calendar_id = ?
            AND ${matchingCancellation}
        ))
      WHERE id = ? AND step = ?
    `).bind(events, tombstones, page.skipped, calendar.id, calendar.id, ...lock),
    db.prepare(`
      WITH ${incomingEvents}
      UPDATE calendar_events AS event SET title = incoming.title, location = incoming.location,
        start_day = incoming.start_day, end_day = incoming.end_day, start_at = incoming.start_at, end_at = incoming.end_at,
        time_zone = incoming.time_zone, google_description = incoming.description, google_updated_at = incoming.updated_at,
        google_calendar_name = ?, google_recurring_event_id = incoming.recurring_id, google_original_start = incoming.original_start,
        google_cancelled = 0, revision = revision + 1
      FROM incoming WHERE event.owner_id = ? AND event.google_calendar_id = ? AND event.google_event_id = incoming.provider_id
        AND incoming.updated_at > event.google_updated_at AND ${claimed}
    `).bind(events, calendar.name, owner, calendar.id, ...lock),
    // Each counter uses the row count of the event write immediately before it in this batch.
    db.prepare("UPDATE google_calendar_imports SET updated = updated + changes() WHERE id = ? AND step = ?").bind(...lock),
    db.prepare(`
      WITH ${incomingEvents}
      INSERT INTO calendar_events (
        owner_id, id, title, location, start_day, end_day, start_at, end_at, time_zone,
        google_calendar_id, google_event_id, google_calendar_name, google_updated_at,
        google_description, google_recurring_event_id, google_original_start
      )
      SELECT ?, id, title, location, start_day, end_day, start_at, end_at, time_zone,
        ?, provider_id, ?, updated_at, description, recurring_id, original_start
      FROM incoming WHERE ${claimed}
      ON CONFLICT(owner_id, google_calendar_id, google_event_id) DO NOTHING
    `).bind(events, owner, calendar.id, calendar.name, ...lock),
    db.prepare("UPDATE google_calendar_imports SET added = added + changes() WHERE id = ? AND step = ?").bind(...lock),
    db.prepare(`
      WITH ${cancelledEvents}
      UPDATE calendar_events AS event SET google_cancelled = 1, revision = revision + 1,
        google_updated_at = COALESCE((
          SELECT MAX(tombstones.updated_at) FROM tombstones WHERE ${matchingCancellation}
        ), event.google_updated_at)
      WHERE event.owner_id = ? AND event.google_calendar_id = ? AND ${claimed}
        AND EXISTS (SELECT 1 FROM tombstones WHERE ${matchingCancellation})
    `).bind(tombstones, owner, calendar.id, ...lock),
    db.prepare(`
      UPDATE google_calendar_imports SET cancelled = cancelled + changes(), calendar_index = ?, events_page = ?,
        stage = CASE WHEN ? THEN 'complete' ELSE stage END,
        access_token = CASE WHEN ? THEN NULL ELSE access_token END,
        calendars = CASE WHEN ? THEN '[]' ELSE calendars END,
        expires_at = CASE WHEN ? THEN unixepoch() + 3600 ELSE expires_at END
      WHERE id = ? AND step = ?
    `).bind(index, page.next, complete, complete, complete, complete, ...lock),
  ]);
  return result[0].meta.changes === 1;
}
