CREATE TABLE account_app_access (
    account_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    app_key TEXT NOT NULL,
    granted_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    granted_at INTEGER NOT NULL,
    PRIMARY KEY (account_id, app_key)
);

-- Hello World was available to every account before access became configurable.
INSERT INTO account_app_access (account_id, app_key, granted_at)
SELECT id, 'hello-world', unixepoch() FROM users;
