// Phone reminders. A phone turns reminders on (src/app/Reminders.tsx) and saves its push subscription
// with the person it belongs to. Every minute the cron sends each task's reminder, at its local
// time on the days it's due and not done yet, only to phones whose person the task notifies: John's
// phone never gets Mary's reminders. "Done" on the notification ticks the task (public/sw.js).
// Browsers get Web Push (worker/webpush.ts); the phone app gets FCM (worker/fcm.ts) and draws its own
// notification (ReminderMessagingService.java).
//
// Calendar events can have a reminder too (so many minutes before they start, kept on the Google
// event): it goes to the phones of the event's people, or everyone's for a family event or one from a
// calendar that's no one's, and tapping it opens the calendar.
import type { Device } from './auth';
import type { Calendar, EventRecord, Person, PushInfo, Task, TaskChange, TaskDone } from '../src/data/types';
import { whoFor } from '../src/data/calendar';
import { calendarPeople } from '../src/data/select';
import { changesByTask, doneByTask, dueItem } from '../src/data/tasks';
import { family } from './home';
import { describeRepeat, shiftDay } from '../src/lib/repeat';
import { sendFcm } from './fcm';
import { sendPush, vapid, type Subscription } from './webpush';
import { bad, done, json, notFound, readJson } from './http';
import { PERSON, validTz } from './validate';
import { loadReminders } from './tasks';

/** A reminder goes out if its time was within this many minutes (the cron runs every minute; this
 * covers a few missed runs) */
const WINDOW_MIN = 15;
const MAX_SUBS = 50;

interface SubRow extends Subscription {
  /** 'web': a browser's push subscription; 'app': the phone app, with its FCM token as the endpoint */
  kind: 'web' | 'app';
  device_id: string;
  person: string;
  tz: string;
}

/**
 * Browsers' push services. The Worker POSTs to a saved endpoint every time a reminder is due, so only
 * these are accepted: otherwise any signed-in device could have it send requests anywhere.
 * Chrome, Edge on Android and Samsung Internet use FCM; Firefox, Mozilla's autopush; Safari, Apple's;
 * Edge on Windows, WNS.
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /\.push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/,
  /\.notify\.windows\.com$/,
];

/** Whether a subscription's endpoint is one of the push services */
export function isPushService(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  return url.protocol === 'https:' && !url.port && !url.username && PUSH_HOSTS.some((h) => h.test(url.hostname));
}

/** An FCM registration token, as the phone app gets it from Firebase */
const FCM_TOKEN = /^[A-Za-z0-9_:-]{100,400}$/;

interface Reminder {
  title: string;
  body: string;
  tag: string;
  task?: string;
  day?: string;
  by?: string | null;
  /** What tapping it opens: 'calendar' for an event's (else Tasks) */
  view?: 'calendar';
}

/** Send to one phone, by Web Push or FCM. 404/410: the subscription is gone. */
const deliver = (env: Env, s: SubRow, m: Reminder, subject: string, ttl?: number) =>
  s.kind === 'app' ? sendFcm(env, s.endpoint, { ...m }, ttl) : sendPush(env, s, m, subject, ttl);

/** The app's address, for the VAPID "sub" claim (push services want a way to reach the sender) */
async function subject(env: Env): Promise<string> {
  const row = await env.DB.prepare("SELECT value FROM config WHERE key = 'origin'").first<{ value: string }>();
  return row?.value ?? 'https://example.com';
}

/** GET /api/push: the key to subscribe with, who has reminders on, and this device's subscriptions */
export async function getPush(env: Env, device: Device): Promise<Response> {
  const [v, rows] = await Promise.all([
    vapid(env),
    env.DB.prepare('SELECT endpoint, device_id, person FROM push_subs').all<
      Pick<SubRow, 'endpoint' | 'device_id' | 'person'>
    >(),
  ]);
  return json<PushInfo>({
    key: v.publicKey,
    people: [...new Set(rows.results.map((r) => r.person))],
    mine: rows.results
      .filter((r) => r.device_id === device.id)
      .map((r) => ({ endpoint: r.endpoint, person: r.person })),
  });
}

/**
 * PUT /api/push: turn reminders on for this phone. A browser sends its push subscription
 * ({ endpoint, keys: { p256dh, auth }, person, tz }); the phone app its FCM token
 * ({ kind: 'app', token, person, tz }).
 */
export async function savePush(req: Request, env: Env, device: Device): Promise<Response> {
  const b = await readJson<{
    kind?: unknown;
    token?: unknown;
    endpoint?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown };
    person?: unknown;
    tz?: unknown;
  }>(req);
  const app = b?.kind === 'app';
  const endpoint = app ? b?.token : b?.endpoint,
    p256dh = app ? '' : b?.keys?.p256dh,
    auth = app ? '' : b?.keys?.auth,
    person = b?.person;
  if (app) {
    if (typeof endpoint !== 'string' || !FCM_TOKEN.test(endpoint)) return bad('Bad token');
  } else {
    if (typeof endpoint !== 'string' || endpoint.length > 1000 || !isPushService(endpoint)) return bad('Bad endpoint');
    if (typeof p256dh !== 'string' || !/^[A-Za-z0-9_-]{80,100}$/.test(p256dh)) return bad('Bad key');
    if (typeof auth !== 'string' || !/^[A-Za-z0-9_-]{16,32}$/.test(auth)) return bad('Bad key');
  }
  if (typeof person !== 'string' || !PERSON.test(person) || person === 'any') return bad('Bad person');
  if (!validTz(b?.tz)) return bad('Bad time zone');
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subs').first<number>('n');
  if ((count ?? 0) >= MAX_SUBS) return bad('Too many phones');
  const [saved] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO push_subs (endpoint, kind, device_id, person, p256dh, auth, tz, created_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 FROM devices WHERE id = ?3
       ON CONFLICT (endpoint) DO UPDATE SET kind = excluded.kind, device_id = excluded.device_id,
         person = excluded.person, p256dh = excluded.p256dh, auth = excluded.auth, tz = excluded.tz`,
    ).bind(endpoint, app ? 'app' : 'web', device.id, person, p256dh, auth, b!.tz, new Date().toISOString()),
    env.DB.prepare("INSERT OR REPLACE INTO config (key, value) SELECT 'origin', ? FROM devices WHERE id = ?").bind(
      new URL(req.url).origin,
      device.id,
    ),
  ]);
  return saved.meta.changes ? json({ ok: true }) : bad('Signed out', 401);
}

/** DELETE /api/push ({ endpoint }): turn reminders off for this phone */
export async function deletePush(req: Request, env: Env, device: Device): Promise<Response> {
  const b = await readJson<{ endpoint?: unknown }>(req);
  if (typeof b?.endpoint !== 'string') return bad('Bad endpoint');
  await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ? AND device_id = ?').bind(b.endpoint, device.id).run();
  return done();
}

/** POST /api/push/test ({ endpoint }): a test notification to this phone */
export async function testPush(req: Request, env: Env, device: Device): Promise<Response> {
  const b = await readJson<{ endpoint?: unknown }>(req);
  const sub = await env.DB.prepare('SELECT * FROM push_subs WHERE endpoint = ? AND device_id = ?')
    .bind(b?.endpoint ?? '', device.id)
    .first<SubRow>();
  if (!sub) return notFound('Reminders are off on this phone');
  const status = await deliver(
    env,
    sub,
    { title: 'Reminders are on 🎉', body: 'Task reminders for you will show up here.', tag: 'test' },
    await subject(env),
    600,
  );
  if (status === 404 || status === 410) await forget(env, sub.endpoint);
  if (status === 503 && sub.kind === 'app') return bad('App reminders aren’t set up on the server yet', 503);
  return status < 300 ? json({ ok: true }) : bad('The push service said ' + status, 502);
}

const forget = (env: Env, endpoint: string) =>
  env.DB.batch([
    env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(endpoint),
    env.DB.prepare('DELETE FROM push_sent WHERE endpoint = ?').bind(endpoint),
  ]);

/** 'YYYY-MM-DD' and minutes since midnight, now, in a time zone */
export function localNow(tz: string, at = new Date()): { day: string; minutes: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return { day: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Whether a reminder at `hhmm` is in its sending window now: 0 for today's, 1 for yesterday's, else -1 */
function windowDay(hhmm: string, minutes: number): number {
  return (
    [0, 1].find((back) => {
      const ago = minutes + back * 1440 - minutesOf(hhmm);
      return ago >= 0 && ago < WINDOW_MIN;
    }) ?? -1
  );
}

/**
 * Could any reminder be due now? `times`: every reminder time in use; `zones`: the phones' time
 * zones. Most minutes nothing is, and this answers that without loading any tasks.
 */
export function anyInWindow(times: string[], zones: string[], at = new Date()): boolean {
  return zones.some((tz) => {
    const { minutes } = localNow(tz, at);
    return times.some((t) => windowDay(t, minutes) >= 0);
  });
}

/**
 * Which reminders should go out now for a phone in `tz`: tasks with a reminder time in the last few
 * minutes, due that day (not overdue from before) and not done, that notify `person`. Just after
 * midnight, that includes yesterday's late-evening reminders (11:59 PM). An occurrence changed on its
 * own (TaskChange) goes by its own reminder and who gets it; a skipped one sends nothing, and a moved
 * one reminds on the day it moved to.
 */
export function dueReminders(
  tasks: Task[],
  done: TaskDone[],
  person: string,
  tz: string,
  at = new Date(),
  changes: TaskChange[] = [],
): { task: Task; day: string }[] {
  const { day: today, minutes } = localNow(tz, at);
  const by = doneByTask(done);
  const ch = changesByTask(changes);
  return tasks.flatMap((t) =>
    // Today's occurrence, or yesterday's (when its time is still within the window)
    [0, 1].flatMap((back) => {
      const day = shiftDay(today, -back);
      const item = dueItem(t, by.get(t.id) ?? [], day, day, ch.get(t.id));
      const it = item?.task;
      if (!item || item.done || item.overdue || !it?.remind || !it.notify.includes(person)) return [];
      return windowDay(it.remind, minutes) === back ? [{ task: it, day: item.day }] : [];
    }),
  );
}

/** An event with a reminder, and the calendar settings that say whose it is */
export interface EventReminder {
  rec: EventRecord & { remind: number };
  cal: Pick<Calendar, 'person' | 'byName'>;
}

/** Local midnight at the start of `day` in a time zone, as a moment (ms) */
export function zonedMidnight(day: string, tz: string): number {
  const utc = Date.parse(day + 'T00:00:00Z');
  // How far the zone's clock is ahead of UTC at a moment
  const ahead = (t: number) => {
    const l = localNow(tz, new Date(t));
    return Date.parse(l.day + 'T00:00:00Z') + l.minutes * 60000 - t;
  };
  // Twice, in case midnight falls on the other side of a daylight-saving change from the first guess
  const first = utc - ahead(utc);
  return utc - ahead(first);
}

/** When an event's reminder goes out (all day: before local midnight on its first day) */
export const eventRemindAt = (rec: EventReminder['rec'], tz: string): number =>
  (rec.allDay ? zonedMidnight(rec.start, tz) : Date.parse(rec.start)) - rec.remind * 60000;

/**
 * Which event reminders should go out now to `person`'s phone in `tz`: those whose time was in the
 * last few minutes, for events that are theirs (or everyone's)
 */
export function dueEventReminders(
  events: EventReminder[],
  people: Person[],
  person: string,
  tz: string,
  at = new Date(),
): EventReminder[] {
  const now = at.getTime();
  const everyone = calendarPeople(people);
  return events.filter(({ rec, cal }) => {
    const when = eventRemindAt(rec, tz);
    if (when > now || now - when >= WINDOW_MIN * 60000) return false;
    const who = whoFor(rec, cal as Calendar, everyone);
    return !who.length || who.includes(person);
  });
}

/** An event reminder's words: "3:30 PM · in 30 min · Dr. Lee", "Tomorrow · all day" */
export function eventBody(rec: EventReminder['rec'], tz: string, at = new Date()): string {
  const parts: string[] = [];
  if (rec.allDay) {
    const days = Math.round((Date.parse(rec.start) - Date.parse(localNow(tz, at).day)) / 864e5);
    parts.push(days <= 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`, 'all day');
  } else {
    const start = new Date(rec.start);
    parts.push(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(start));
    const mins = Math.round((start.getTime() - at.getTime()) / 60000);
    if (mins >= 1) {
      const local = localNow(tz, start).day;
      const today = localNow(tz, at).day;
      parts.push(
        local !== today
          ? 'tomorrow'
          : mins < 60
            ? `in ${mins} min`
            : `in ${Math.round(mins / 60)} ${Math.round(mins / 60) === 1 ? 'hour' : 'hours'}`,
      );
    }
  }
  if (rec.location) parts.push(rec.location);
  return parts.join(' · ');
}

/**
 * Events with a reminder that could go out about now: starting from a couple of days ago to a week
 * and a bit ahead (reminders go out at most a week before). Read every minute, so through the index
 * of events with a reminder (migrations/0024).
 */
async function loadEventReminders(env: Env, at: Date): Promise<EventReminder[]> {
  const today = localNow('UTC', at).day;
  const { results } = await env.DB.prepare(
    `SELECT e.data, c.person, c.by_name FROM events e JOIN calendars c ON c.id = e.calendar_id
     WHERE json_extract(e.data, '$.remind') IS NOT NULL AND c.shown = 1
       AND json_extract(e.data, '$.start') >= ?1 AND json_extract(e.data, '$.start') < ?2`,
  )
    .bind(shiftDay(today, -2), shiftDay(today, 9))
    .all<{ data: string; person: string; by_name: number }>();
  return results.map((r) => ({
    rec: JSON.parse(r.data) as EventReminder['rec'],
    cal: { person: r.person, byName: !!r.by_name },
  }));
}

/** Cron: send the reminders that are due */
export async function sendReminders(env: Env, at = new Date()): Promise<void> {
  // This runs every minute, so first a cheap check (three small reads) for whether anything could be due
  const [subRows, timeRows] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM push_subs'),
    env.DB.prepare(
      `SELECT DISTINCT remind FROM tasks WHERE remind IS NOT NULL
       UNION SELECT DISTINCT json_extract(data, '$.remind') FROM task_changes WHERE json_extract(data, '$.remind') IS NOT NULL`,
    ),
  ]);
  const subs = subRows.results as unknown as SubRow[];
  if (!subs.length) return;
  const times = (timeRows.results as { remind: string }[]).map((r) => r.remind);
  const events = await loadEventReminders(env, at);
  if (events.length) await sendEventReminders(env, subs, events, at);
  if (!anyInWindow(times, [...new Set(subs.map((s) => s.tz))], at)) return;
  const { tasks, done, changes } = await loadReminders(env, at);
  const lists = new Map(
    (
      await env.DB.prepare('SELECT id, title, emoji FROM lists').all<{ id: string; title: string; emoji: string }>()
    ).results.map((l) => [l.id, l]),
  );
  const sub = await subject(env);
  for (const s of subs) {
    for (const { task: t, day } of dueReminders(tasks, done, s.person, s.tz, at, changes)) {
      // Claim it first, so overlapping cron runs don't both send
      const { meta } = await env.DB.prepare(
        `INSERT OR IGNORE INTO push_sent (task_id, day, endpoint, sent_at)
         SELECT ?1, ?2, ?3, ?4 FROM push_subs WHERE endpoint = ?3 AND device_id = ?5`,
      )
        .bind(t.id, day, s.endpoint, new Date().toISOString(), s.device_id)
        .run();
      if (!meta.changes) continue;
      const list = t.listId ? lists.get(t.listId) : undefined;
      const status = await deliver(
        env,
        s,
        {
          title: [t.emoji, t.title].filter(Boolean).join(' '),
          body: list
            ? `From ${[list.emoji, list.title || 'Untitled list'].filter(Boolean).join(' ')}`
            : t.notes
              ? t.notes.slice(0, 200)
              : t.repeat
                ? describeRepeat(t.repeat)
                : 'Reminder',
          tag: `${t.id}:${day}`,
          task: t.id,
          day,
          by: t.who === 'any' ? null : t.who,
        },
        sub,
      );
      if (status === 404 || status === 410) {
        await forget(env, s.endpoint);
        break;
      }
    }
  }
}

/** Send the event reminders that are due to each phone, once each (push_sent, keyed by the event and its start) */
async function sendEventReminders(env: Env, subs: SubRow[], all: EventReminder[], at: Date): Promise<void> {
  // Most minutes none is due on any phone: then that's all, without loading the family
  const now = at.getTime();
  const zones = [...new Set(subs.map((s) => s.tz))];
  const events = all.filter(({ rec }) =>
    zones.some((tz) => {
      const when = eventRemindAt(rec, tz);
      return when <= now && now - when < WINDOW_MIN * 60000;
    }),
  );
  if (!events.length) return;
  const people = await family(env);
  const sub = await subject(env);
  for (const s of subs) {
    for (const { rec } of dueEventReminders(events, people, s.person, s.tz, at)) {
      const { meta } = await env.DB.prepare(
        `INSERT OR IGNORE INTO push_sent (task_id, day, endpoint, sent_at)
         SELECT ?1, ?2, ?3, ?4 FROM push_subs WHERE endpoint = ?3 AND device_id = ?5`,
      )
        .bind(`event:${rec.calendar}:${rec.id}`, rec.start, s.endpoint, new Date().toISOString(), s.device_id)
        .run();
      if (!meta.changes) continue;
      const status = await deliver(
        env,
        s,
        {
          title: [rec.emoji, rec.title].filter(Boolean).join(' '),
          body: eventBody(rec, s.tz, at),
          tag: `event:${rec.id}:${rec.start}`,
          view: 'calendar',
        },
        sub,
      );
      if (status === 404 || status === 410) {
        await forget(env, s.endpoint);
        break;
      }
    }
  }
}

/** Daily cron: forget reminders sent over a month ago (push_sent only has to cover today and yesterday) */
export async function prunePushSent(env: Env, at = new Date()): Promise<void> {
  await env.DB.prepare('DELETE FROM push_sent WHERE day < ?')
    .bind(shiftDay(localNow('UTC', at).day, -30))
    .run();
}
