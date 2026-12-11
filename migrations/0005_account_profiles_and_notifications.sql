ALTER TABLE users ADD COLUMN display_name TEXT
    CHECK (display_name IS NULL OR length(display_name) BETWEEN 1 AND 64);

CREATE TABLE notifications (
    id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 100),
    message TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 2000),
    sent_at INTEGER NOT NULL,
    sent_by TEXT REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE notification_recipients (
    account_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    notification_id TEXT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
    read_at INTEGER,
    dismissed_at INTEGER,
    PRIMARY KEY (account_id, notification_id)
);

CREATE INDEX notification_recipients_unread ON notification_recipients(account_id)
    WHERE read_at IS NULL AND dismissed_at IS NULL;
