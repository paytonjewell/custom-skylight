-- Christmas planning (worker/christmas.ts): the people we buy for, the family groups they're in, the
-- Christmas get-togethers gifts are given at, and the gifts themselves. Ids come from the app, like lists.

-- The get-togethers (e.g. Christmas Eve at Grandma's): each gift is given at one of them
CREATE TABLE xmas_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  position REAL NOT NULL,
  created_at TEXT NOT NULL
);

-- Family groups (e.g. Mom's side), which sort the people into bands on the page
CREATE TABLE xmas_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  position REAL NOT NULL,
  created_at TEXT NOT NULL
);

-- Someone we buy for. Not a dashboard profile: grandparents, cousins, teachers… group_id is NULL for
-- people in no group (or whose group was deleted).
CREATE TABLE xmas_people (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  group_id TEXT,
  position REAL NOT NULL,
  created_at TEXT NOT NULL
);

-- A gift for one person. status: idea (still to buy) → ordered → received → wrapped. event_id is NULL
-- until it's given an event. image: the version of its picture in R2 (gifts/<id>/<version>), or ''.
CREATE TABLE xmas_gifts (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  event_id TEXT,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'idea',
  image TEXT NOT NULL DEFAULT '',
  position REAL NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX xmas_gifts_person ON xmas_gifts (person_id, position);
