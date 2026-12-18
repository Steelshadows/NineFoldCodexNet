CREATE TABLE calendar_series (
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    event TEXT NOT NULL CHECK (json_valid(event)),
    repeat_rule TEXT NOT NULL CHECK (json_valid(repeat_rule)),
    revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
    PRIMARY KEY (owner_id, id)
);

CREATE TABLE calendar_series_exclusions (
    owner_id TEXT NOT NULL,
    series_id TEXT NOT NULL,
    first_day INTEGER NOT NULL,
    end_day INTEGER NOT NULL CHECK (end_day > first_day),
    PRIMARY KEY (owner_id, series_id, first_day, end_day),
    FOREIGN KEY (owner_id, series_id) REFERENCES calendar_series(owner_id, id) ON DELETE CASCADE
);

CREATE TABLE calendar_series_plans (
    owner_id TEXT NOT NULL,
    series_id TEXT NOT NULL,
    occurrence_day INTEGER NOT NULL,
    mood TEXT,
    spoons INTEGER NOT NULL CHECK (typeof(spoons) = 'integer' AND spoons BETWEEN -12 AND 12),
    note TEXT NOT NULL CHECK (length(note) <= 400),
    revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
    PRIMARY KEY (owner_id, series_id, occurrence_day),
    FOREIGN KEY (owner_id, series_id) REFERENCES calendar_series(owner_id, id) ON DELETE CASCADE
);

CREATE TABLE calendar_clear_requests (
    owner_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
    id TEXT NOT NULL,
    criteria TEXT NOT NULL CHECK (json_valid(criteria)),
    expires_at INTEGER NOT NULL,
    claim TEXT
);

CREATE INDEX calendar_clear_requests_session ON calendar_clear_requests(session_hash);
