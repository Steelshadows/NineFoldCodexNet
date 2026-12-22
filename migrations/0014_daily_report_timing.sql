ALTER TABLE daily_reports ADD COLUMN timing TEXT CHECK (timing IS NULL OR json_valid(timing));
