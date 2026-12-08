// Habit history: streaks, completion rate and the heatmap's days, from a habit's repeat rule and
// when it was done. Pure functions.
//
// Streaks count due days only: a weekday habit isn't broken by the weekend, and today doesn't break
// a streak until it's over. Habits that repeat from when they were done ("3 days after it's done")
// keep their streak while each completion comes before the next one is due. Ones done so many
// times a week count weeks instead: a streak is weeks in a row that got there.
import { dayDiff, isDay, mondayOf, occursOn, shiftDay, type Repeat } from '../lib/repeat';
import type { Task, TaskDone } from './types';

/** How a day looks on the heatmap */
export type Cell = 'done' | 'missed' | 'due' | 'off';

export interface HabitStats {
  /** What the streaks count: due days, or weeks that got to so many times */
  unit: 'day' | 'week';
  /** Due days (or weeks) in a row it was done (up to today) */
  current: number;
  /** The longest run in the history we have (about a year) */
  best: number;
  /** Share of due days done over the last 30 days (0–1), or null if none were due */
  rate: number | null;
  /** Day → how it looks, from `from` to today */
  cells: Map<string, Cell>;
}

/** Days between due dates for "after it's done" repeats (a month counts as 31) */
function interval(r: Extract<Repeat, { kind: 'afterDone' }>): number {
  return r.every * (r.unit === 'month' ? 31 : r.unit === 'week' ? 7 : 1) + (r.offset ?? 0);
}

export function habitStats(t: Task, rows: TaskDone[], today: string, from: string): HabitStats {
  const r = t.repeat;
  const done = new Set(rows.map((x) => x.day));
  const cells = new Map<string, Cell>();
  if (!r || !isDay(from)) return { unit: 'day', current: 0, best: 0, rate: null, cells };
  const first = dayDiff(r.start, from) > 0 ? from : r.start;
  const last = r.until && r.until < today ? r.until : today;

  if (r.kind === 'perWeek') return weekStats(r.times, done, first, last, today);

  if (r.kind === 'afterDone') {
    for (let d = first; d <= today; d = shiftDay(d, 1)) cells.set(d, done.has(d) ? 'done' : 'off');
    const days = [...done].filter((d) => d <= today).sort();
    const gap = interval(r);
    let run = 0,
      best = 0;
    days.forEach((d, i) => {
      run = i > 0 && dayDiff(days[i - 1], d) <= gap ? run + 1 : 1;
      best = Math.max(best, run);
    });
    // Overdue now: the streak is over
    const last = days[days.length - 1];
    const current = last && dayDiff(last, today) <= gap ? run : 0;
    return { unit: 'day', current, best, rate: null, cells };
  }

  let run = 0,
    best = 0,
    due30 = 0,
    done30 = 0;
  const since30 = shiftDay(today, -29);
  for (let d = first; d <= last; d = shiftDay(d, 1)) {
    const due = occursOn(r, d);
    const hit = done.has(d);
    cells.set(d, hit ? 'done' : !due ? 'off' : d === today ? 'due' : 'missed');
    if (!due) continue;
    if (hit) {
      run++;
      best = Math.max(best, run);
    } else if (d !== today) {
      run = 0; // missed; today only counts once it's done
    }
    if (d >= since30 && (hit || d !== today)) {
      due30++;
      if (hit) done30++;
    }
  }
  return { unit: 'day', current: run, best, rate: due30 ? done30 / due30 : null, cells };
}

/**
 * So many times a week: a streak is weeks in a row that got there (this week only once it has; its
 * first week, which may have started midweek, doesn't break one). In a week that fell short, the days
 * it wasn't done show as missed; in one that got there, they were just days off. The rate is times
 * done over the last 30 days against what the target asks for in 30 days.
 */
function weekStats(times: number, done: Set<string>, first: string, last: string, today: string): HabitStats {
  const cells = new Map<string, Cell>();
  let run = 0,
    best = 0,
    done30 = 0;
  const since30 = shiftDay(today, -29);
  for (let monday = mondayOf(first); monday <= last; monday = shiftDay(monday, 7)) {
    const days = Array.from({ length: 7 }, (_, i) => shiftDay(monday, i)).filter((d) => d >= first && d <= last);
    const count = days.filter((d) => done.has(d)).length;
    const met = count >= times;
    const thisWeek = monday === mondayOf(today);
    for (const d of days) {
      if (done.has(d)) cells.set(d, 'done');
      else if (met) cells.set(d, 'off');
      else if (thisWeek) cells.set(d, d === today ? 'due' : 'off');
      else cells.set(d, 'missed');
      if (done.has(d) && d >= since30) done30++;
    }
    if (met) {
      run++;
      best = Math.max(best, run);
    } else if (!thisWeek && monday !== mondayOf(first)) run = 0;
  }
  return { unit: 'week', current: run, best, rate: Math.min(1, done30 / ((times * 30) / 7)), cells };
}
