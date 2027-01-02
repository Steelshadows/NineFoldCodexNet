ALTER TABLE calendar_events ADD COLUMN background INTEGER NOT NULL DEFAULT 0 CHECK (background IN (0,1));
ALTER TABLE calendar_series ADD COLUMN presets TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(presets));
ALTER TABLE users ADD COLUMN force_proliferate INTEGER NOT NULL DEFAULT 0 CHECK (force_proliferate IN (0,1));
