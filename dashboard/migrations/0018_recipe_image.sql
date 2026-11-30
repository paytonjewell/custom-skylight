-- A recipe's own picture, shown instead of its emoji: the version of the image in R2
-- (recipes/<id>/<version>.jpg, worker/kitchen.ts), or '' for none. A new picture gets a new version,
-- so its address changes and nothing shows a cached old one.
ALTER TABLE recipes ADD COLUMN image TEXT NOT NULL DEFAULT '';
