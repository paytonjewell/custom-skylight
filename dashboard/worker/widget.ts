// The phone app's Tasks widget (TasksWidget.java): one person's list for today, worked out here with the
// same rules as the Tasks screen (src/data/tasks.ts) so the widget only has to draw it. Each widget has
// the Tasks screen's show settings of its own (TasksWidgetConfigure.java): which sections, and all
// tasks, only those to do or only done ones.
import type { Task, WidgetTask, WidgetTasks } from '../src/data/types';
import { SLOTS, dueOn, type DueItem } from '../src/data/tasks';
import { describeRepeat } from '../src/lib/repeat';
import { fmtTime, shortDay } from '../src/lib/days';
import { family } from './home';
import { bad, json } from './http';
import { localNow } from './push';
import { loadTasks } from './tasks';
import { validTz } from './validate';

const SECTION_IDS = ['habits', ...SLOTS.map(([s]) => s)];
type Show = 'all' | 'todo' | 'done';

/**
 * GET /api/widget/tasks?person=<id or 'any'>[&sections=habits,morning,…][&show=all|todo|done]
 * No sections: all of them. Unknown ids are ignored.
 */
export async function getWidgetTasks(env: Env, url: URL): Promise<Response> {
  const who = url.searchParams.get('person') ?? '';
  const asked = (url.searchParams.get('sections') ?? '').split(',').filter((s) => SECTION_IDS.includes(s));
  const shown = (section: string) => !asked.length || asked.includes(section);
  const showParam = url.searchParams.get('show');
  const show: Show = showParam === 'todo' || showParam === 'done' ? showParam : 'all';
  const p =
    who === 'any'
      ? { id: 'any', name: 'Anyone', tone: 0 }
      : (await family(env)).find((x) => x.id === who && x.tasks !== false);
  if (!p) return bad('No such person', 404);

  const tz = validTz(env.HOME_TZ) ? env.HOME_TZ : 'UTC';
  const today = localNow(tz).day;
  const [{ tasks, done, changes }, lists] = await Promise.all([
    loadTasks(env),
    env.DB.prepare('SELECT id, title, emoji FROM lists').all<{ id: string; title: string; emoji: string }>(),
  ]);
  // The rules ask which day a task was checked off on, in the Worker's own zone (UTC). Pin each
  // completion to midday of its day at home, so that comes out as the household's day.
  const local = done.map((d) => ({ ...d, at: `${localNow(tz, new Date(d.at)).day}T12:00:00.000Z` }));
  // This person's today (an occurrence given to someone else for the day counts as theirs). Only the
  // shown sections; counts use all of those, rows skip what `show` hides
  const items = dueOn(tasks, local, today, today, changes).filter(
    (x) => x.task.who === p.id && shown(x.task.habit ? 'habits' : x.task.slot),
  );
  const visible = (x: DueItem) => (show === 'todo' ? !x.done : show === 'done' ? !!x.done : true);
  // Done ones at the bottom of their group, as on the Tasks screen (a stable sort keeps the rest in order)
  const doneLast = (list: DueItem[]) => list.slice().sort((a, b) => Number(!!a.done) - Number(!!b.done));
  const listNames = new Map(
    lists.results.map((l) => [l.id, [l.emoji, l.title || 'Untitled list'].filter(Boolean).join(' ')]),
  );

  const row = (x: DueItem): WidgetTask => ({
    id: x.task.id,
    title: x.task.title,
    emoji: x.task.emoji,
    done: !!x.done,
    overdue: x.overdue,
    note: note(x, today, listNames),
  });
  const groups = [
    { label: 'Habits', items: items.filter((x) => x.task.habit) },
    ...SLOTS.map(([slot, label]) => ({ label, items: items.filter((x) => !x.task.habit && x.task.slot === slot) })),
  ]
    .map((g) => ({ label: g.label, items: doneLast(g.items.filter(visible)).map(row) }))
    .filter((g) => g.items.length);

  return json<WidgetTasks>({
    person: { id: p.id, name: p.name, tone: p.tone },
    day: today,
    done: items.filter((x) => x.done).length,
    total: items.length,
    groups,
  });
}

/** The line under a task's title, as its row on the Tasks screen shows it (src/views/tasks/PersonList.tsx) */
function note(x: DueItem, today: string, lists: Map<string, string>): string {
  const t: Task = x.task;
  const sub = x.overdue
    ? `Overdue · ${shortDay(x.day, today)}`
    : t.repeat
      ? describeRepeat(t.repeat)
      : t.listId
        ? (lists.get(t.listId) ?? '')
        : '';
  const at = t.remind && !x.done ? fmtTime(t.remind) : '';
  return [sub, at].filter(Boolean).join(' · ');
}
