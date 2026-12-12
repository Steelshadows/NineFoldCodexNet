CREATE TABLE spoon_plans (
    owner_id TEXT NOT NULL,
    event_id TEXT NOT NULL,
    mood TEXT,
    spoons INTEGER NOT NULL DEFAULT 0 CHECK (typeof(spoons) = 'integer' AND spoons BETWEEN -12 AND 12),
    note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 400),
    revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
    PRIMARY KEY (owner_id, event_id),
    FOREIGN KEY (owner_id, event_id) REFERENCES calendar_events(owner_id, id) ON DELETE CASCADE
);
