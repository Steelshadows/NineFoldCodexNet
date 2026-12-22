CREATE TABLE lists (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 100),
    checklist INTEGER NOT NULL CHECK (checklist IN (0, 1)),
    priority INTEGER NOT NULL CHECK (priority IN (0, 1)),
    randomise INTEGER NOT NULL CHECK (randomise IN (0, 1)),
    items TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(items) AND json_type(items) = 'array'),
    revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
    updated_at INTEGER NOT NULL,
    CHECK (checklist = 1 OR priority = 1)
);

CREATE INDEX lists_owner ON lists(owner_id);

CREATE TABLE list_editors (
    list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    account_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (list_id, account_id)
);

CREATE INDEX list_editors_account ON list_editors(account_id, list_id);
