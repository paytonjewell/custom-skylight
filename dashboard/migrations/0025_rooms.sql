-- Rooms (or areas) of the home that chores belong to: the House screen shows how each is doing. A
-- task with a room is a chore; deleting a room leaves its chores as plain tasks.
CREATE TABLE rooms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '',
  -- Order on the House screen, ascending
  position REAL NOT NULL,
  created_at TEXT NOT NULL
);
ALTER TABLE tasks ADD COLUMN room TEXT;
