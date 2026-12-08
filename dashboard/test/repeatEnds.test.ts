// Tests for repeats that end (`until`) and ones done so many times a week ('perWeek'): the rule
// (src/lib/repeat.ts), what's due (src/data/tasks.ts), habit stats (src/data/habits.ts) and the
// editor's controls (src/views/tasks/repeatControls.ts)
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { habitStats } from '../src/data/habits.ts';
import { dueItem, nextDue } from '../src/data/tasks.ts';
import type { Task, TaskDone } from '../src/data/types.ts';
import {
  describeRepeat,
  nextOccurrence,
  nthOccurrence,
  occursOn,
  parseRepeat,
  type Repeat,
} from '../src/lib/repeat.ts';
import { toControls, toRepeat } from '../src/views/tasks/repeatControls.ts';

const task = (repeat: Repeat): Task => ({
  id: 't',
  title: 'Task',
  emoji: '',
  who: 'john',
  repeat,
  due: null,
  slot: 'anytime',
  time: null,
  habit: true,
  onCalendar: false,
  remind: null,
  notify: [],
  listId: null,
  listItemId: null,
  created: '2026-01-01T00:00:00Z',
});
const done = (...days: string[]): TaskDone[] =>
  days.map((day) => ({ task: 't', day, at: day + 'T12:00:00Z', by: null }));

// 2026-12-07 is a Monday
const MON = '2026-12-07';

test('until: due through its last day, then never again', () => {
  const r: Repeat = { kind: 'daily', start: '2026-12-01', until: '2026-12-10' };
  assert.equal(occursOn(r, '2026-12-10'), true);
  assert.equal(occursOn(r, '2026-12-11'), false);
  assert.equal(nextOccurrence(r, '2026-12-11'), null);
  assert.equal(describeRepeat(r), 'Daily until Dec 10');
  // Past its end it counts as finished on All tasks
  assert.deepEqual(nextDue(task(r), [], '2026-12-12'), { day: null, overdue: false, done: true });
});

test('until: an "after it is done" repeat stops once its next due day is past the end', () => {
  const r: Repeat = { kind: 'afterDone', every: 1, unit: 'week', start: '2026-12-01', until: '2026-12-10' };
  // Done on the 5th: next due the 12th, after the end
  assert.equal(dueItem(task(r), done('2026-12-05'), '2026-12-12', '2026-12-12'), null);
  // Done on the 2nd: due the 9th, still in
  assert.ok(dueItem(task(r), done('2026-12-02'), '2026-12-09', '2026-12-09'));
});

test('nthOccurrence turns "after N times" into a last day', () => {
  // Mondays and Thursdays, from a Monday: Mon 7, Thu 10, Mon 14, Thu 17
  const r: Repeat = { kind: 'weekly', days: [1, 4], start: MON };
  assert.equal(nthOccurrence(r, MON, 4), '2026-12-17');
  assert.equal(nthOccurrence(r, MON, 1), MON);
  // Ten days of antibiotics
  assert.equal(nthOccurrence({ kind: 'daily', start: MON }, MON, 10), '2026-12-16');
});

test('parseRepeat checks until and times a week', () => {
  assert.deepEqual(parseRepeat({ kind: 'daily', start: MON, until: '2026-12-20' }), {
    kind: 'daily',
    start: MON,
    until: '2026-12-20',
  });
  assert.equal(parseRepeat({ kind: 'daily', start: MON, until: '2026-12-01' }), null); // before it starts
  assert.equal(parseRepeat({ kind: 'daily', start: MON, until: 'soon' }), null);
  assert.deepEqual(parseRepeat({ kind: 'perWeek', times: 3, start: MON }), { kind: 'perWeek', times: 3, start: MON });
  assert.equal(parseRepeat({ kind: 'perWeek', times: 7, start: MON }), null);
  assert.equal(parseRepeat({ kind: 'perWeek', times: 0, start: MON }), null);
});

test('perWeek: due each day until done that many times that week', () => {
  const t = task({ kind: 'perWeek', times: 2, start: MON });
  const rows = done(MON, '2026-12-08');
  // Monday and Tuesday done: they show ticked, with the count so far
  assert.deepEqual(dueItem(t, rows, MON, '2026-12-09')?.week, { done: 1, times: 2 });
  assert.deepEqual(dueItem(t, rows, '2026-12-08', '2026-12-09')?.week, { done: 2, times: 2 });
  assert.ok(dueItem(t, rows, '2026-12-08', '2026-12-09')?.done);
  // The rest of the week isn't due
  assert.equal(dueItem(t, rows, '2026-12-09', '2026-12-09'), null);
  assert.equal(dueItem(t, rows, '2026-12-13', '2026-12-09'), null);
  // Next Monday starts over
  const next = dueItem(t, rows, '2026-12-14', '2026-12-09');
  assert.ok(next && !next.done && !next.overdue);
  assert.deepEqual(next.week, { done: 0, times: 2 });
  // A day it wasn't done is never overdue
  const one = done(MON);
  assert.equal(dueItem(t, one, '2026-12-09', '2026-12-09')?.overdue, false);
  assert.equal(dueItem(t, one, '2026-12-09', '2026-12-09')?.done, null);
});

test('perWeek: All tasks shows next week once this week is done', () => {
  const t = task({ kind: 'perWeek', times: 2, start: MON });
  assert.equal(nextDue(t, done(MON, '2026-12-08'), '2026-12-08').day, '2026-12-14');
  assert.equal(nextDue(t, done(MON), '2026-12-08').day, '2026-12-08');
});

test('perWeek habits: streaks count weeks that got there', () => {
  const t = task({ kind: 'perWeek', times: 2, start: '2026-11-16' });
  const rows = done(
    // Week of Nov 16: twice. Nov 23: once (missed). Nov 30: twice. Dec 7 (this week): once so far
    '2026-11-17',
    '2026-11-20',
    '2026-11-25',
    '2026-11-30',
    '2026-12-02',
    '2026-12-08',
  );
  const s = habitStats(t, rows, '2026-12-09', '2026-01-01');
  assert.equal(s.unit, 'week');
  assert.equal(s.current, 1); // this week isn't over, so it doesn't break the streak
  assert.equal(s.best, 1);
  // Short week: the days it wasn't done were missed; in a week that got there they were days off
  assert.equal(s.cells.get('2026-11-24'), 'missed');
  assert.equal(s.cells.get('2026-11-18'), 'off');
  assert.equal(s.cells.get('2026-12-09'), 'due');
  // Finish this week: two in a row
  assert.equal(habitStats(t, [...rows, ...done('2026-12-09')], '2026-12-09', '2026-01-01').current, 2);
});

test('the editor round-trips times a week', () => {
  const r: Repeat = { kind: 'perWeek', times: 4, start: MON };
  const c = toControls(r, MON);
  assert.equal(c.mode, 'custom');
  assert.equal(c.custom, 'perWeek');
  assert.deepEqual(toRepeat(c, MON), r);
  assert.equal(describeRepeat(r), '4 times a week');
});
