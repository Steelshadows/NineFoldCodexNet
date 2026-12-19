-- One shared construction site. The version and write tag fence all writes
-- within the same D1 batch, including score posting and stock transfers.
CREATE TABLE monument_world (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    revision INTEGER NOT NULL DEFAULT 0,
    writer TEXT,
    state TEXT
);
INSERT INTO monument_world (id) VALUES (1);

CREATE TABLE monument_builders (
    account_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    tag TEXT NOT NULL UNIQUE,
    state TEXT NOT NULL,
    score INTEGER NOT NULL DEFAULT 0,
    seen_at INTEGER
);
CREATE INDEX monument_active ON monument_builders(seen_at) WHERE seen_at IS NOT NULL;
CREATE INDEX monument_scores ON monument_builders(score DESC);

CREATE TABLE monument_receipts (
    play_id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    closed_at INTEGER NOT NULL,
    summary TEXT NOT NULL
);
CREATE INDEX monument_history ON monument_receipts(account_id, closed_at DESC);

CREATE TABLE monument_work (
    account_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    play_id TEXT NOT NULL,
    sequence INTEGER NOT NULL,
    completed_at INTEGER NOT NULL,
    detail TEXT NOT NULL,
    PRIMARY KEY(play_id, sequence)
);
CREATE INDEX monument_work_history ON monument_work(account_id, completed_at DESC);

CREATE TABLE monument_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender TEXT REFERENCES monument_builders(account_id) ON DELETE CASCADE,
    sent_at INTEGER NOT NULL,
    message TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 160)
);
CREATE INDEX monument_chat_time ON monument_messages(sent_at);

CREATE TABLE monument_reports (
    message_id INTEGER NOT NULL REFERENCES monument_messages(id) ON DELETE CASCADE,
    reporter TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY(message_id, reporter)
);
