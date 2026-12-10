CREATE TABLE member_invitations (
    token_hash TEXT PRIMARY KEY NOT NULL,
    issued_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    issued_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    redeemed_by TEXT UNIQUE REFERENCES users(id) ON DELETE SET NULL,
    redeemed_at INTEGER
);

CREATE TABLE challenges_with_invites (
    id_hash TEXT PRIMARY KEY NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('setup', 'sign-in', 'backup', 'invite')),
    value TEXT NOT NULL,
    user_id TEXT,
    setup_hash TEXT,
    expires_at INTEGER NOT NULL
);

INSERT INTO challenges_with_invites (id_hash, kind, value, user_id, setup_hash, expires_at)
SELECT id_hash, kind, value, user_id, setup_hash, expires_at FROM challenges;

DROP TABLE challenges;
ALTER TABLE challenges_with_invites RENAME TO challenges;
CREATE INDEX challenges_expiry ON challenges(expires_at);
