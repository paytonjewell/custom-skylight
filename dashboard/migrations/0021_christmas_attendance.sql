-- Which Christmas events each person will be at (worker/christmas.ts): a JSON array of event ids, or
-- NULL for all of them (events added later included). An event's tab shows only the people at it.
ALTER TABLE xmas_people ADD COLUMN events TEXT;
