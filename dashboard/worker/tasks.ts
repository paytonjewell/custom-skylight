// Tasks API: tasks, when they were done, occurrences of repeating ones changed on their own, steps
// checked off, and the rooms chores belong to (D1: tasks, task_done, task_changes, task_step_done,
// rooms). Ids are made by the app, so changes show at once there and are
// saved here in the background, one at a time.
import type { Room, Slot, Step, Task, TaskChange, TaskDone, TasksInfo } from '../src/data/types';
import { isDay, parseRepeat } from '../src/lib/repeat';
import { bad, done, json, notFound, now, readJson } from './http';
import { ID, PERSON, readIds, reorder, str } from './validate';

const MAX_TITLE = 200;
const MAX_EMOJI = 16;
const MAX_NOTES = 2000;
const MAX_STEPS = 30;
const MAX_DONE = 5000;
/** How far back completions are sent to the app (habit heatmaps show a year) */
const HISTORY_DAYS = 400;
const SLOTS: Slot[] = ['morning', 'afternoon', 'evening', 'anytime'];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

interface TaskRow {
  id: string;
  title: string;
  emoji: string;
  who: string;
  repeat: string | null;
  due: string | null;
  slot: Slot;
  time: string | null;
  habit: number;
  on_calendar: number;
  remind: string | null;
  notify: string;
  list_id: string | null;
  list_item_id: string | null;
  created_at: string;
  position: number | null;
  notes: string;
  room: string | null;
  steps: string;
  must: number;
}
interface DoneRow {
  task_id: string;
  day: string;
  done_at: string;
  done_by: string | null;
}

const toTask = (r: TaskRow): Task => ({
  id: r.id,
  title: r.title,
  emoji: r.emoji,
  who: r.who,
  repeat: r.repeat ? JSON.parse(r.repeat) : null,
  due: r.due,
  slot: r.slot,
  time: r.time,
  habit: !!r.habit,
  onCalendar: !!r.on_calendar,
  remind: r.remind,
  notify: JSON.parse(r.notify),
  listId: r.list_id,
  listItemId: r.list_item_id,
  created: r.created_at,
  ...(r.notes ? { notes: r.notes } : {}),
  ...(r.room ? { room: r.room } : {}),
  ...(r.must ? { must: true } : {}),
  ...(r.steps && r.steps !== '[]' ? { steps: JSON.parse(r.steps) as Step[] } : {}),
  ...(r.position != null ? { position: r.position } : {}),
});
const toDone = (r: DoneRow): TaskDone => ({ task: r.task_id, day: r.day, at: r.done_at, by: r.done_by });
const toChange = (r: { task_id: string; day: string; data: string }): TaskChange => ({
  ...JSON.parse(r.data),
  task: r.task_id,
  day: r.day,
});

const loaded = (tasks: D1Result, rows: D1Result, changes: D1Result, rooms?: D1Result, steps?: D1Result): TasksInfo => ({
  tasks: (tasks.results as unknown as TaskRow[]).map(toTask),
  done: (rows.results as unknown as DoneRow[]).map(toDone),
  changes: (changes.results as unknown as { task_id: string; day: string; data: string }[]).map(toChange),
  rooms: (rooms?.results ?? []) as unknown as Room[],
  stepDone: ((steps?.results ?? []) as unknown as { task_id: string; step_id: string; day: string }[]).map((r) => ({
    task: r.task_id,
    step: r.step_id,
    day: r.day,
  })),
});
/** Occurrence changes for days from `since` (or moved to one) */
const changesSince = (env: Env, since: string, where = '1') =>
  env.DB.prepare(
    `SELECT task_id, day, data FROM task_changes
     WHERE (day >= ?1 OR json_extract(data, '$.moveTo') >= ?1) AND ${where} ORDER BY day`,
  ).bind(since);

/** Tasks, their completions from about the last year, and occurrence changes over the same time */
export async function loadTasks(env: Env): Promise<TasksInfo> {
  const since = new Date(Date.now() - HISTORY_DAYS * 864e5).toISOString().slice(0, 10);
  const [tasks, rows, changes, rooms, steps] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM tasks ORDER BY created_at'),
    env.DB.prepare('SELECT task_id, day, done_at, done_by FROM task_done WHERE day >= ? ORDER BY done_at').bind(since),
    changesSince(env, since),
    env.DB.prepare('SELECT id, name, emoji FROM rooms ORDER BY position, created_at'),
    env.DB.prepare('SELECT task_id, step_id, day FROM task_step_done WHERE day >= ?').bind(since),
  ]);
  return loaded(tasks, rows, changes, rooms, steps);
}

/**
 * Tasks with a reminder, and just the completions that decide whether one is due now (worker/push.ts
 * dueReminders, through src/data/tasks.ts dueItem), which looks at: a completion for today or
 * yesterday (in any time zone), one checked off in the last day or so whatever day it was for, and
 * the latest one (afterDone repeats count from it; a one-off is finished by any). So: the last few
 * days' rows plus each task's latest, instead of a year of history every minute.
 */
export async function loadReminders(env: Env, at = new Date()): Promise<TasksInfo> {
  const recent = new Date(at.getTime() - 3 * 864e5).toISOString();
  // With a reminder: the task's own, or one occurrence's (a change can give one to a task without)
  const reminded = `(remind IS NOT NULL OR id IN (SELECT task_id FROM task_changes
    WHERE json_extract(data, '$.remind') IS NOT NULL AND day >= ?1))`;
  const [tasks, rows, changes] = await env.DB.batch([
    env.DB.prepare(`SELECT * FROM tasks WHERE ${reminded} ORDER BY created_at`).bind(recent.slice(0, 10)),
    env.DB.prepare(
      `SELECT task_id, day, done_at, done_by FROM task_done d
       WHERE task_id IN (SELECT id FROM tasks WHERE ${reminded})
         AND (day >= ?1 OR done_at >= ?2 OR day = (SELECT MAX(day) FROM task_done m WHERE m.task_id = d.task_id))
       ORDER BY done_at`,
    ).bind(recent.slice(0, 10), recent),
    changesSince(env, recent.slice(0, 10)),
  ]);
  return loaded(tasks, rows, changes);
}

/** GET /api/tasks: { tasks, done } */
export async function getTasks(env: Env): Promise<Response> {
  return json<TasksInfo>(await loadTasks(env));
}

/** Task fields from the app, checked. `partial` allows any subset (for edits). */
export function fields(v: unknown, partial: boolean): Partial<Task> | null {
  const b = v as Record<string, unknown> | null;
  if (!b || typeof b !== 'object') return null;
  const out: Partial<Task> = {};
  const has = (k: string) => b[k] !== undefined;
  const need = (k: string) => has(k) || partial;
  if (!need('title') || !need('who') || !need('slot')) return null;
  if (has('title')) {
    if (typeof b.title !== 'string' || !b.title.trim() || b.title.length > MAX_TITLE) return null;
    out.title = b.title.trim();
  }
  if (has('emoji')) {
    if (typeof b.emoji !== 'string' || b.emoji.length > MAX_EMOJI) return null;
    out.emoji = b.emoji;
  }
  if (has('notes')) {
    if (typeof b.notes !== 'string' || b.notes.length > MAX_NOTES) return null;
    out.notes = b.notes.trim();
  }
  if (has('who')) {
    if (typeof b.who !== 'string' || !PERSON.test(b.who)) return null;
    out.who = b.who;
  }
  if (has('repeat')) {
    const repeat = b.repeat === null ? null : parseRepeat(b.repeat);
    if (b.repeat !== null && !repeat) return null;
    out.repeat = repeat;
  }
  if (has('due')) {
    if (b.due !== null && !isDay(b.due)) return null;
    out.due = b.due as string | null;
  }
  if (has('slot')) {
    if (!SLOTS.includes(b.slot as Slot)) return null;
    out.slot = b.slot as Slot;
  }
  for (const k of ['time', 'remind'] as const) {
    if (!has(k)) continue;
    if (b[k] !== null && !(typeof b[k] === 'string' && TIME.test(b[k]))) return null;
    out[k] = b[k] as string | null;
  }
  for (const k of ['habit', 'onCalendar', 'must'] as const) {
    if (!has(k)) continue;
    if (typeof b[k] !== 'boolean') return null;
    out[k] = b[k];
  }
  for (const k of ['listId', 'listItemId', 'room'] as const) {
    if (!has(k)) continue;
    if (b[k] !== null && !(typeof b[k] === 'string' && ID.test(b[k]))) return null;
    out[k] = b[k] as string | null;
  }
  if (has('steps')) {
    const st = b.steps;
    if (
      !Array.isArray(st) ||
      st.length > MAX_STEPS ||
      !st.every(
        (x) =>
          x &&
          typeof x.id === 'string' &&
          ID.test(x.id) &&
          typeof x.title === 'string' &&
          x.title.trim() &&
          x.title.length <= MAX_TITLE,
      ) ||
      new Set(st.map((x) => x.id)).size !== st.length
    )
      return null;
    out.steps = st.map((x) => ({ id: x.id, title: x.title.trim() }));
  }
  if (has('position')) {
    if (b.position !== null && !(typeof b.position === 'number' && Number.isFinite(b.position))) return null;
    out.position = b.position as number | null;
  }
  if (has('notify')) {
    const n = b.notify;
    if (!Array.isArray(n) || n.length > 10 || !n.every((p) => typeof p === 'string' && PERSON.test(p))) return null;
    out.notify = [...new Set(n as string[])];
  }
  return out;
}

/** A completion from the app, checked */
export function doneRow(v: unknown): Pick<TaskDone, 'day' | 'at' | 'by'> | null {
  const d = v as Partial<TaskDone> | null;
  if (!d || !isDay(d.day) || typeof d.at !== 'string' || Number.isNaN(Date.parse(d.at))) return null;
  if (d.by != null && !(typeof d.by === 'string' && PERSON.test(d.by))) return null;
  return { day: d.day, at: new Date(d.at).toISOString(), by: d.by ?? null };
}

const insertDone = (env: Env, id: string, d: Pick<TaskDone, 'day' | 'at' | 'by'>) =>
  env.DB.prepare('INSERT OR REPLACE INTO task_done (task_id, day, done_at, done_by) VALUES (?, ?, ?, ?)').bind(
    id,
    d.day,
    d.at,
    d.by,
  );

/**
 * POST /api/tasks ({ id, ...task, done? }): a new task. `done` (its completions) comes with it when
 * a deleted task is brought back with Undo.
 */
export async function addTask(req: Request, env: Env): Promise<Response> {
  const b = await readJson<Record<string, unknown>>(req);
  const f = fields(b, false);
  if (!b || !f || typeof b.id !== 'string' || !ID.test(b.id)) return bad('Expected a task');
  const raw = b.done ?? [];
  if (!Array.isArray(raw) || raw.length > MAX_DONE) return bad('Bad done');
  const rows = raw.map(doneRow);
  if (rows.some((r) => !r)) return bad('Bad done');
  const at = now();
  try {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO tasks (id, title, emoji, who, repeat, due, slot, time, habit, on_calendar, remind, notify, list_id, list_item_id, created_at, updated_at, position, notes, room, steps, must)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        b.id,
        f.title,
        f.emoji ?? '',
        f.who,
        f.repeat ? JSON.stringify(f.repeat) : null,
        f.due ?? null,
        f.slot,
        f.time ?? null,
        f.habit ? 1 : 0,
        f.onCalendar ? 1 : 0,
        f.remind ?? null,
        JSON.stringify(f.notify ?? []),
        f.listId ?? null,
        f.listItemId ?? null,
        typeof b.created === 'string' && !Number.isNaN(Date.parse(b.created)) ? new Date(b.created).toISOString() : at,
        at,
        f.position ?? null,
        f.notes ?? '',
        f.room ?? null,
        JSON.stringify(f.steps ?? []),
        f.must ? 1 : 0,
      ),
      ...rows.map((r) => insertDone(env, b.id as string, r!)),
    ]);
  } catch (e) {
    if (String(e).includes('UNIQUE')) return bad('Already exists', 409);
    throw e;
  }
  return json({ ok: true }, 201);
}

const COLUMNS: Record<string, [string, (v: never) => unknown]> = {
  title: ['title', (v) => v],
  emoji: ['emoji', (v) => v],
  who: ['who', (v) => v],
  repeat: ['repeat', (v) => (v ? JSON.stringify(v) : null)],
  due: ['due', (v) => v],
  slot: ['slot', (v) => v],
  time: ['time', (v) => v],
  habit: ['habit', (v) => (v ? 1 : 0)],
  onCalendar: ['on_calendar', (v) => (v ? 1 : 0)],
  remind: ['remind', (v) => v],
  notify: ['notify', (v) => JSON.stringify(v)],
  listId: ['list_id', (v) => v],
  listItemId: ['list_item_id', (v) => v],
  position: ['position', (v) => v],
  notes: ['notes', (v) => v],
  room: ['room', (v) => v],
  steps: ['steps', (v) => JSON.stringify(v ?? [])],
  must: ['must', (v) => (v ? 1 : 0)],
};

/** PATCH /api/tasks/:id (any task fields) */
export async function editTask(req: Request, env: Env, id: string): Promise<Response> {
  const f = fields(await readJson(req), true);
  const keys = f ? Object.keys(f) : [];
  if (!f || !keys.length) return bad('Expected task fields');
  const sets = keys.map((k) => COLUMNS[k][0] + ' = ?').join(', ');
  const values = keys.map((k) => COLUMNS[k][1](f[k as keyof Task] as never));
  const { meta } = await env.DB.prepare(`UPDATE tasks SET ${sets}, updated_at = ? WHERE id = ?`)
    .bind(...values, now(), id)
    .run();
  return meta.changes ? done() : notFound('No such task');
}

/** DELETE /api/tasks/:id (and its history and occurrence changes) */
export async function deleteTask(env: Env, id: string): Promise<Response> {
  const [, , , gone] = await env.DB.batch([
    env.DB.prepare('DELETE FROM task_done WHERE task_id = ?').bind(id),
    env.DB.prepare('DELETE FROM task_changes WHERE task_id = ?').bind(id),
    env.DB.prepare('DELETE FROM task_step_done WHERE task_id = ?').bind(id),
    env.DB.prepare('DELETE FROM tasks WHERE id = ?').bind(id),
  ]);
  return gone.meta.changes ? done() : notFound('No such task');
}

/**
 * An occurrence change from the app, checked: skip, moveTo, and the task fields one occurrence can
 * have its own of (who, slot, time, remind, notify). Never the title or emoji.
 */
function changeFields(v: unknown): Omit<TaskChange, 'task' | 'day'> | null {
  const b = v as Record<string, unknown> | null;
  if (!b || typeof b !== 'object') return null;
  const allowed = ['skip', 'moveTo', 'who', 'slot', 'time', 'remind', 'notify'];
  if (Object.keys(b).some((k) => !allowed.includes(k))) return null;
  const out: Omit<TaskChange, 'task' | 'day'> = {};
  if (b.skip !== undefined) {
    if (typeof b.skip !== 'boolean') return null;
    if (b.skip) out.skip = true;
  }
  if (b.moveTo !== undefined) {
    if (!isDay(b.moveTo)) return null;
    out.moveTo = b.moveTo;
  }
  const { skip, moveTo, ...rest } = b;
  const f = fields(rest, true);
  if (!f) return null;
  return { ...out, ...f } as Omit<TaskChange, 'task' | 'day'>;
}

/** PUT /api/tasks/:id/changes/:day: this occurrence's own changes (replacing any it had) */
export async function setChange(req: Request, env: Env, id: string, day: string): Promise<Response> {
  const c = changeFields(await readJson(req));
  if (!c) return bad('Expected an occurrence change');
  if (!(await env.DB.prepare('SELECT 1 FROM tasks WHERE id = ?').bind(id).first())) return notFound('No such task');
  await env.DB.prepare('INSERT OR REPLACE INTO task_changes (task_id, day, data) VALUES (?, ?, ?)')
    .bind(id, day, JSON.stringify(c))
    .run();
  return done();
}

/** DELETE /api/tasks/:id/changes/:day: back to the task's usual */
export async function clearChange(env: Env, id: string, day: string): Promise<Response> {
  await env.DB.prepare('DELETE FROM task_changes WHERE task_id = ? AND day = ?').bind(id, day).run();
  return done();
}

/** PUT /api/tasks/:id/done/:day ({ at, by? }): mark done for that due day */
export async function markDone(req: Request, env: Env, id: string, day: string): Promise<Response> {
  const b = await readJson<Record<string, unknown>>(req);
  const d = doneRow({ ...b, day });
  if (!d) return bad('Expected { at, by? }');
  if (!(await env.DB.prepare('SELECT 1 FROM tasks WHERE id = ?').bind(id).first())) return notFound('No such task');
  await insertDone(env, id, d).run();
  return done();
}

/** DELETE /api/tasks/:id/done/:day: not done after all (its steps for that day too) */
export async function unmarkDone(env: Env, id: string, day: string): Promise<Response> {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM task_done WHERE task_id = ? AND day = ?').bind(id, day),
    env.DB.prepare('DELETE FROM task_step_done WHERE task_id = ? AND day = ?').bind(id, day),
  ]);
  return done();
}

/** PUT /api/tasks/:id/steps/:step/done/:day: a step checked off for that due day */
export async function markStep(env: Env, id: string, step: string, day: string): Promise<Response> {
  const { meta } = await env.DB.prepare(
    'INSERT OR IGNORE INTO task_step_done (task_id, step_id, day) SELECT ?1, ?2, ?3 FROM tasks WHERE id = ?1',
  )
    .bind(id, step, day)
    .run();
  if (meta.changes) return done();
  return (await env.DB.prepare('SELECT 1 FROM tasks WHERE id = ?').bind(id).first())
    ? done()
    : notFound('No such task');
}

/** DELETE /api/tasks/:id/steps/:step/done/:day */
export async function unmarkStep(env: Env, id: string, step: string, day: string): Promise<Response> {
  await env.DB.prepare('DELETE FROM task_step_done WHERE task_id = ? AND step_id = ? AND day = ?')
    .bind(id, step, day)
    .run();
  return done();
}

const MAX_ROOM_NAME = 60;
const MAX_ROOMS = 50;

/** POST /api/rooms ({ id, name, emoji }): a new room, last on the House screen */
export async function addRoom(req: Request, env: Env): Promise<Response> {
  const b = await readJson<{ id?: unknown; name?: unknown; emoji?: unknown }>(req);
  if (!b || typeof b.id !== 'string' || !ID.test(b.id) || !str(b.name, MAX_ROOM_NAME) || !b.name.trim())
    return bad('Expected { id, name, emoji }');
  if (!str(b.emoji ?? '', MAX_EMOJI)) return bad('Bad emoji');
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM rooms').first<number>('n');
  if ((count ?? 0) >= MAX_ROOMS) return bad('Too many rooms');
  try {
    await env.DB.prepare(
      'INSERT INTO rooms (id, name, emoji, position, created_at) VALUES (?, ?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM rooms), ?)',
    )
      .bind(b.id, b.name.trim(), b.emoji ?? '', now())
      .run();
  } catch (e) {
    if (String(e).includes('UNIQUE')) return bad('Already exists', 409);
    throw e;
  }
  return json({ ok: true }, 201);
}

/** PATCH /api/rooms/:id ({ name?, emoji? }) */
export async function editRoom(req: Request, env: Env, id: string): Promise<Response> {
  const b = await readJson<{ name?: unknown; emoji?: unknown }>(req);
  const name = b?.name,
    emoji = b?.emoji;
  if (
    !b ||
    (name === undefined && emoji === undefined) ||
    (name !== undefined && !(str(name, MAX_ROOM_NAME) && name.trim())) ||
    (emoji !== undefined && !str(emoji, MAX_EMOJI))
  )
    return bad('Expected { name?, emoji? }');
  const sets = [name !== undefined && 'name = ?', emoji !== undefined && 'emoji = ?'].filter(Boolean).join(', ');
  const values = [...(name !== undefined ? [(name as string).trim()] : []), ...(emoji !== undefined ? [emoji] : [])];
  const { meta } = await env.DB.prepare(`UPDATE rooms SET ${sets} WHERE id = ?`)
    .bind(...values, id)
    .run();
  return meta.changes ? done() : notFound('No such room');
}

/** DELETE /api/rooms/:id: its chores stay, as plain tasks */
export async function deleteRoom(env: Env, id: string): Promise<Response> {
  const [, gone] = await env.DB.batch([
    env.DB.prepare('UPDATE tasks SET room = NULL WHERE room = ?').bind(id),
    env.DB.prepare('DELETE FROM rooms WHERE id = ?').bind(id),
  ]);
  return gone.meta.changes ? done() : notFound('No such room');
}

/** PUT /api/rooms/order ({ ids }) */
export async function orderRooms(req: Request, env: Env): Promise<Response> {
  const ids = await readIds(req, MAX_ROOMS);
  if (!ids) return bad('Expected { ids }');
  await reorder(env, 'rooms', ids);
  return done();
}
