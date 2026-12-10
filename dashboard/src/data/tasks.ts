// What's due: which tasks show on the Tasks screen for a day, from the tasks, their repeat rules
// (src/lib/repeat.ts), when they were done, and occurrences changed on their own (TaskChange:
// skipped, moved to another day, or someone else's, another part of the day, time or reminder).
// Pure functions, shared with the Worker (reminders, the phone widget).
import { shortDay } from '../lib/days';
import {
  carriesOver,
  dayOf,
  describeRepeat,
  dueAfter,
  endedBy,
  mondayOf,
  nextOccurrence,
  occursOn,
  prevOccurrence,
  shiftDay,
} from '../lib/repeat';
import type { Checklist, Slot, StepDone, Task, TaskChange, TaskDone } from './types';

/** A task as it shows on a day: the due day it's for, and whether that's been done */
export interface DueItem {
  /** The task as it is this time (an occurrence's own who, part of the day, time and reminder) */
  task: Task;
  /** This occurrence's own changes, if it has any */
  change?: TaskChange;
  /** The due day this counts for ('YYYY-MM-DD'); checking it off records this day */
  day: string;
  done: TaskDone | null;
  /** A missed due day still waiting (weekly-or-rarer repeats, dated one-offs) */
  overdue: boolean;
  /** "So many times a week": how many times it's been done that week (this day's included), of how many */
  week?: { done: number; times: number };
}

/** Parts of the day, in the order they show (Anytime first) */
export const SLOTS: [Slot, string][] = [
  ['anytime', 'Anytime'],
  ['morning', 'Morning'],
  ['afternoon', 'Afternoon'],
  ['evening', 'Evening'],
];

/** Completions by task id */
export function doneByTask(done: TaskDone[]): Map<string, TaskDone[]> {
  return Map.groupBy(done, (d) => d.task);
}

/** Occurrence changes by task id (none when there aren't any yet, as in a copy saved before they existed) */
export function changesByTask(changes: TaskChange[] | undefined): Map<string, TaskChange[]> {
  return Map.groupBy(changes ?? [], (c) => c.task);
}

/** The task as one occurrence has it */
export function withChange(t: Task, c: TaskChange | undefined): Task {
  if (!c) return t;
  return {
    ...t,
    who: c.who ?? t.who,
    slot: c.slot ?? t.slot,
    time: c.time !== undefined ? c.time : t.time,
    remind: c.remind !== undefined ? c.remind : t.remind,
    notify: c.notify ?? t.notify,
  };
}

/** The latest due day it was done for */
const lastDay = (rows: TaskDone[]) =>
  rows.reduce<string | undefined>((a, r) => (!a || r.day > a ? r.day : a), undefined);
/** The day a completion was checked off (local time) */
const checkedOn = (r: TaskDone) => dayOf(new Date(r.at));

/** Times it was done in `day`'s week (Monday to Sunday), up to `day`; `before`: not counting `day` itself */
export function doneInWeek(rows: TaskDone[], day: string, before = false): number {
  const monday = mondayOf(day);
  return rows.filter((x) => x.day >= monday && (before ? x.day < day : x.day <= day)).length;
}

/**
 * One task on `day` (seen from `today`), or null if it doesn't show. Past days show what was due
 * and what was done; future days show what's coming. Overdue carry-overs only show on today.
 */
export function dueItem(
  t: Task,
  rows: TaskDone[],
  day: string,
  today: string,
  /** This task's occurrence changes */
  changes: TaskChange[] = [],
): DueItem | null {
  const r = t.repeat;
  const changeOn = (d: string) => (changes.length ? changes.find((c) => c.day === d) : undefined);
  /** The occurrence due on `due`, as it is this time */
  const occurrence = (due: string, overdue: boolean): DueItem => {
    const change = changeOn(due);
    return {
      task: withChange(t, change),
      ...(change ? { change } : {}),
      day: due,
      done: rows.find((x) => x.day === due) ?? null,
      overdue,
    };
  };
  if (r?.kind === 'perWeek') {
    // Due each day of the week until it's been done that many times. A day it was done shows (ticked)
    // even past that; days it wasn't done just aren't due once the week's count is reached.
    if (!occursOn(r, day) || changeOn(day)?.skip) return null;
    const done = rows.find((x) => x.day === day) ?? null;
    const before = doneInWeek(rows, day, true);
    if (!done && before >= r.times) return null;
    const change = changeOn(day);
    return {
      task: withChange(t, change),
      ...(change ? { change } : {}),
      day,
      done,
      overdue: false,
      week: { done: before + (done ? 1 : 0), times: r.times },
    };
  }
  if (r && r.kind !== 'afterDone') {
    // A repeating task due this very day is that day's: done only if this day was checked off. (A
    // check-off made this day for another day, like catching up on yesterday, mustn't stand in for
    // it.) Unless that occurrence was skipped, or moved to another day.
    if (occursOn(r, day)) {
      const c = changeOn(day);
      if (!c?.skip && !c?.moveTo) return occurrence(day, false);
    }
    // An occurrence moved onto this day
    const moved = changes.find((c) => c.moveTo === day && !c.skip && occursOn(r, c.day));
    if (moved) return occurrence(moved.day, false);
  }

  // Checked off on this day: shows (ticked) that day, whatever due day it was for
  const doneThatDay = rows.find((x) => checkedOn(x) === day);
  if (doneThatDay) return { task: t, day: doneThatDay.day, done: doneThatDay, overdue: false };

  if (!r) {
    if (rows.length) return null; // done on another day
    if (t.due === day) return { task: t, day, done: null, overdue: false };
    // Undated, or late: waits on today's list
    if (day === today && (!t.due || t.due < today))
      return { task: t, day: t.due ?? today, done: null, overdue: !!t.due };
    return null;
  }
  if (r.kind === 'afterDone') {
    // Its changes are for the day it's due (it has only the one occurrence at a time)
    const due = dueAfter(r, lastDay(rows));
    if (endedBy(r, due)) return null;
    const change = changeOn(due);
    const task = withChange(t, change);
    const extra = change ? { change } : {};
    // Overdue, unless it was moved to today ("Move all to today")
    const moved = !!change?.moveTo && change.moveTo >= today;
    if (day === today && due <= today)
      return { task, ...extra, day: today, done: null, overdue: due < today && !moved };
    return day > today && due === day ? { task, ...extra, day, done: null, overdue: false } : null;
  }
  if (day !== today || !carriesOver(r)) return null;
  // The last due day before today, if it was missed (a skipped one wasn't; one moved to today or
  // later isn't missed yet)
  const prev = prevOccurrence(r, shiftDay(today, -1));
  if (!prev || rows.some((x) => x.day === prev)) return null;
  const c = changeOn(prev);
  if (c?.skip || (c?.moveTo && c.moveTo >= today)) return null;
  return occurrence(prev, true);
}

/**
 * Which of a task's steps are done for one due day: all of them once the task is done; otherwise
 * the ones checked off for that day
 */
export function stepsDone(t: Task, day: string, taskDone: boolean, stepDone: StepDone[]): Set<string> {
  const steps = t.steps ?? [];
  if (taskDone) return new Set(steps.map((s) => s.id));
  const ids = new Set(steps.map((s) => s.id));
  return new Set(stepDone.filter((x) => x.task === t.id && x.day === day && ids.has(x.step)).map((x) => x.step));
}

/**
 * Everything showing on `day`, in order: ones given a place (dragged) first, by that place; then
 * overdue, then by time, then oldest first
 */
export function dueOn(
  tasks: Task[],
  /** The history, or doneByTask of it (when calling for many days, build it once) */
  done: TaskDone[] | Map<string, TaskDone[]>,
  day: string,
  today: string,
  /** Occurrence changes, or changesByTask of them */
  changes: TaskChange[] | Map<string, TaskChange[]> = [],
): DueItem[] {
  const by = done instanceof Map ? done : doneByTask(done);
  const ch = changes instanceof Map ? changes : changesByTask(changes);
  return tasks
    .map((t) => dueItem(t, by.get(t.id) ?? [], day, today, ch.get(t.id)))
    .filter((x): x is DueItem => !!x)
    .sort(
      (a, b) =>
        (a.task.position ?? Infinity) - (b.task.position ?? Infinity) ||
        Number(b.overdue) - Number(a.overdue) ||
        (a.task.time ?? '99').localeCompare(b.task.time ?? '99') ||
        a.task.created.localeCompare(b.task.created),
    );
}

/** Today's list */
export const dueToday = (tasks: Task[], done: TaskDone[], today: string, changes: TaskChange[] = []) =>
  dueOn(tasks, done, today, today, changes);

/** A done item that was checked off after the day it was due ("done late") */
const doneLate = (x: DueItem): boolean => !!x.done && checkedOn(x.done) > x.day;

/** Which of a day's tasks show: all of them (done ones last), only those to do, or only done ones */
export type DoneView = 'all' | 'todo' | 'done';
export const shownIn =
  (view: DoneView) =>
  (x: DueItem): boolean =>
    view === 'todo' ? !x.done : view === 'done' ? !!x.done : true;

/**
 * The line under a task's title, in words, as the Tasks screen and the phone widget show it: when an
 * overdue one was due, when a late one was done, how it repeats, or the list it's a reminder from.
 * `viewing` is the day on screen. `icon` names the screen's small symbol before it. A one-off has none:
 * being on the day's list says when it's due.
 */
export function taskNote(
  x: DueItem,
  today: string,
  viewing: string,
  lists: readonly Pick<Checklist, 'id' | 'title' | 'emoji'>[],
): { text: string; icon?: 'refresh' | 'bell' } | null {
  const t = x.task;
  if (x.overdue) return { text: `From ${shortDay(x.day, today)}` };
  if (x.done && doneLate(x))
    return {
      text:
        viewing === x.day
          ? `Done late · on ${shortDay(dayOf(new Date(x.done.at)), today)}`
          : `Done late · was due ${shortDay(x.day, today)}`,
    };
  if (t.repeat) {
    const week = x.week ? ` · ${x.week.done} of ${x.week.times} this week` : '';
    return { text: describeRepeat(t.repeat) + week, icon: 'refresh' };
  }
  const list = lists.find((l) => l.id === t.listId);
  return list ? { text: [list.emoji, list.title || 'Untitled list'].filter(Boolean).join(' '), icon: 'bell' } : null;
}

/** When a task is next due, for the All tasks list */
export interface NextDue {
  /** null: no date ("whenever"), or a one-off that's done */
  day: string | null;
  overdue: boolean;
  /** A one-off that's been done */
  done: boolean;
}
export function nextDue(t: Task, rows: TaskDone[], today: string, changes: TaskChange[] = []): NextDue {
  if (!t.repeat) {
    if (rows.length) return { day: null, overdue: false, done: true };
    return { day: t.due, overdue: !!t.due && t.due < today, done: false };
  }
  // Past its last day: finished, like a one-off that's done
  if (endedBy(t.repeat, today)) return { day: null, overdue: false, done: true };
  // Due (or overdue) today and not done yet
  const now = dueItem(t, rows, today, today, changes);
  if (now && !now.done) return { day: now.day, overdue: now.overdue, done: false };
  // So many times a week: the next day it would show (next week's, once this week's are done)
  if (t.repeat.kind === 'perWeek') {
    for (let i = 1; i <= 14; i++) {
      const day = shiftDay(today, i);
      if (dueItem(t, rows, day, today, changes)) return { day, overdue: false, done: false };
    }
    return { day: null, overdue: false, done: endedBy(t.repeat, shiftDay(today, 14)) };
  }
  // The next occurrence that isn't skipped (one moved shows on the day it moved to)
  let from = shiftDay(today, 1);
  for (let i = 0; i < 100; i++) {
    const next = nextOccurrence(t.repeat, from, lastDay(rows));
    const c = next ? changes.find((x) => x.day === next) : undefined;
    if (!next || !c?.skip) return { day: c?.moveTo ?? next, overdue: false, done: false };
    from = shiftDay(next, 1);
  }
  return { day: null, overdue: false, done: false };
}
