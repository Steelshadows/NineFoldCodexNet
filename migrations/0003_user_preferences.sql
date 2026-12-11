CREATE TABLE user_preferences (
    user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    theme TEXT NOT NULL DEFAULT 'system' CHECK (theme IN ('system', 'light', 'dark')),
    wallpaper TEXT NOT NULL DEFAULT 'lagoon' CHECK (wallpaper IN ('lagoon', 'twilight', 'sand')),
    home_items TEXT CHECK (home_items IS NULL OR json_valid(home_items)),
    home_revision INTEGER NOT NULL DEFAULT 0 CHECK (home_revision >= 0)
);
