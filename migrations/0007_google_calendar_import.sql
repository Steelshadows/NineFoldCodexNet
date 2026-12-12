ALTER TABLE calendar_events ADD COLUMN google_calendar_id TEXT;
ALTER TABLE calendar_events ADD COLUMN google_event_id TEXT;
ALTER TABLE calendar_events ADD COLUMN google_calendar_name TEXT;
ALTER TABLE calendar_events ADD COLUMN google_updated_at INTEGER;
ALTER TABLE calendar_events ADD COLUMN google_recurring_event_id TEXT;
ALTER TABLE calendar_events ADD COLUMN google_original_start TEXT;
ALTER TABLE calendar_events ADD COLUMN google_description TEXT;
ALTER TABLE calendar_events ADD COLUMN google_cancelled INTEGER NOT NULL DEFAULT 0 CHECK (google_cancelled IN (0, 1));

CREATE UNIQUE INDEX calendar_events_google_source ON calendar_events(owner_id, google_calendar_id, google_event_id);
CREATE INDEX calendar_events_google_series ON calendar_events(owner_id, google_calendar_id, google_recurring_event_id)
    WHERE google_recurring_event_id IS NOT NULL;

CREATE TABLE google_calendar_imports (
    owner_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
    id TEXT NOT NULL UNIQUE,
    step TEXT NOT NULL,
    stage TEXT NOT NULL CHECK (stage IN ('authorizing', 'exchanging', 'selecting', 'running', 'complete')),
    expires_at INTEGER NOT NULL,
    state_hash TEXT,
    verifier TEXT,
    access_token TEXT,
    view_day TEXT NOT NULL,
    calendars TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(calendars)),
    list_page TEXT,
    first_day TEXT,
    last_day TEXT,
    time_zone TEXT,
    calendar_index INTEGER NOT NULL DEFAULT 0,
    events_page TEXT,
    added INTEGER NOT NULL DEFAULT 0,
    updated INTEGER NOT NULL DEFAULT 0,
    skipped INTEGER NOT NULL DEFAULT 0,
    cancelled INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX google_calendar_imports_expiry ON google_calendar_imports(expires_at);
CREATE INDEX google_calendar_imports_session ON google_calendar_imports(session_hash);
