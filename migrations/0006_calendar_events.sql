CREATE TABLE calendar_events (
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
    location TEXT NOT NULL DEFAULT '' CHECK (length(location) <= 160),
    notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 2000),
    start_day INTEGER,
    end_day INTEGER,
    start_at INTEGER,
    end_at INTEGER,
    time_zone TEXT,
    revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
    PRIMARY KEY (owner_id, id),
    CHECK (
        (start_day IS NOT NULL AND end_day IS NOT NULL AND end_day > start_day
            AND start_at IS NULL AND end_at IS NULL AND time_zone IS NULL)
        OR
        (start_day IS NULL AND end_day IS NULL AND start_at IS NOT NULL AND end_at IS NOT NULL
            AND end_at > start_at AND time_zone IS NOT NULL)
    )
);

CREATE INDEX calendar_events_all_day ON calendar_events(owner_id, start_day) WHERE start_day IS NOT NULL;
CREATE INDEX calendar_events_timed ON calendar_events(owner_id, start_at) WHERE start_at IS NOT NULL;
