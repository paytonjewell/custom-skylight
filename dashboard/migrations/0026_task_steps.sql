-- Steps on a task (a bedtime routine: bath, teeth, PJs, story), as JSON [{ id, title }], in order. They
-- share the task's schedule; checking off the last one completes the task.
ALTER TABLE tasks ADD COLUMN steps TEXT NOT NULL DEFAULT '[]';

-- Steps checked off, for the task's due day they count for. Once the task itself is done, all its steps
-- count as done, so these only matter while it's part way.
CREATE TABLE task_step_done (
  task_id TEXT NOT NULL,
  step_id TEXT NOT NULL,
  day TEXT NOT NULL,
  PRIMARY KEY (task_id, day, step_id)
);
