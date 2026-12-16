-- Tasks that have to be done the day they're due: the focus lock (worker/gate.ts) stays on until they are.
ALTER TABLE tasks ADD COLUMN must INTEGER NOT NULL DEFAULT 0;
