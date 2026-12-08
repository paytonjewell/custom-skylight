-- Event reminders (worker/push.ts): the every-minute cron looks for events with a reminder. Only those
-- are in this index, so it reads a handful of rows instead of every event.
CREATE INDEX events_remind ON events (calendar_id) WHERE json_extract(data, '$.remind') IS NOT NULL;
