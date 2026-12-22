CREATE TABLE daily_reports (
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    report_day INTEGER NOT NULL,
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
    mood TEXT,
    spoons INTEGER CHECK (spoons IS NULL OR (typeof(spoons) = 'integer' AND spoons BETWEEN -12 AND 12)),
    note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 2000),
    event_id TEXT,
    revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_id, id)
);

CREATE INDEX daily_reports_day ON daily_reports(owner_id, report_day, created_at);
