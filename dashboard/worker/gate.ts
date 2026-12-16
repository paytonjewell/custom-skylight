// The focus lock: the phone app (GateService.java) and the laptop's browser extension
// (focus-lock-extension/) block distracting apps and sites while someone's must-do tasks aren't done.
import type { Gate } from '../src/data/types';
import { dueOn } from '../src/data/tasks';
import { family } from './home';
import { bad, json } from './http';
import { localNow } from './push';
import { loadTasks } from './tasks';
import { validTz } from './validate';

/**
 * GET /api/gate?person=<id>: that person's must-do tasks still to do today, overdue ones included.
 * Anyone's tasks don't count: they shouldn't lock a particular person's devices.
 */
export async function getGate(env: Env, url: URL): Promise<Response> {
  const who = url.searchParams.get('person') ?? '';
  const p = (await family(env)).find((x) => x.id === who && x.tasks !== false);
  if (!p) return bad('No such person', 404);

  const tz = validTz(env.HOME_TZ) ? env.HOME_TZ : 'UTC';
  const today = localNow(tz).day;
  const { tasks, done, changes } = await loadTasks(env);
  // As in the widget (worker/widget.ts): a completion counts for its day at home, not in UTC
  const local = done.map((d) => ({ ...d, at: `${localNow(tz, new Date(d.at)).day}T12:00:00.000Z` }));
  const remaining = dueOn(tasks, local, today, today, changes)
    .filter((x) => x.task.who === p.id && x.task.must && !x.done)
    .map((x) => x.task.title);

  return json<Gate>({ locked: remaining.length > 0, day: today, remaining });
}
