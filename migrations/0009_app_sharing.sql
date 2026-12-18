CREATE TABLE app_share_requests (
    id TEXT PRIMARY KEY NOT NULL,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    viewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    app_key TEXT NOT NULL,
    submission_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'allowed', 'disallowed', 'revoked')),
    requested_at INTEGER NOT NULL,
    decided_at INTEGER,
    UNIQUE (viewer_id, submission_id),
    CHECK (owner_id <> viewer_id)
);

CREATE UNIQUE INDEX app_share_requests_active
    ON app_share_requests(owner_id, viewer_id, app_key) WHERE status IN ('pending', 'allowed');
CREATE INDEX app_share_requests_owner ON app_share_requests(owner_id, status);
CREATE INDEX app_share_requests_viewer ON app_share_requests(viewer_id, requested_at);

CREATE TABLE app_share_blocks (
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    viewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (owner_id, viewer_id),
    CHECK (owner_id <> viewer_id)
);

ALTER TABLE notifications ADD COLUMN share_request_id TEXT REFERENCES app_share_requests(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX notifications_share_request ON notifications(share_request_id) WHERE share_request_id IS NOT NULL;
