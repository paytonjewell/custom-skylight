-- Occurrences of repeating tasks changed on their own ("just this one"; src/data/types.ts TaskChange):
-- skipped, moved to another day, or someone else's, another part of the day, time or reminder.
CREATE TABLE task_changes (
  task_id TEXT NOT NULL,
  -- The due day it's an occurrence for (YYYY-MM-DD)
  day TEXT NOT NULL,
  -- The change as JSON (skip, moveTo, who, slot, time, remind, notify)
  data TEXT NOT NULL,
  PRIMARY KEY (task_id, day)
);
