// One occurrence of a repeating task changed on its own (src/data/tasks.ts, TaskChange): skipped,
// moved to another day, or given to someone else, another part of the day or reminder, just that once
import { expect, test } from 'vitest';
import { dueOn, nextDue } from '../src/data/tasks';
import type { Task, TaskChange, TaskDone } from '../src/data/types';
import { dueReminders } from '../worker/push';

// Mondays, from Monday 7 December 2026
const weekly: Task = {
  id: 'trash',
  title: 'Trash out',
  emoji: '🗑️',
  who: 'john',
  repeat: { kind: 'weekly', days: [1], start: '2026-12-07' },
  due: null,
  slot: 'evening',
  time: null,
  habit: false,
  onCalendar: false,
  remind: '18:00',
  notify: ['john'],
  listId: null,
  listItemId: null,
  created: '2026-12-01T00:00:00Z',
};
const change = (day: string, c: Omit<TaskChange, 'task' | 'day'>): TaskChange => ({ task: 'trash', day, ...c });
const on = (day: string, changes: TaskChange[], done: TaskDone[] = [], today = day) =>
  dueOn([weekly], done, day, today, changes);

test('with no changes, each Monday is as the task says', () => {
  const [x] = on('2026-12-07', []);
  expect(x).toMatchObject({ day: '2026-12-07', overdue: false, task: { who: 'john', slot: 'evening' } });
  expect(x.change).toBeUndefined();
});

test('a skipped Monday isn’t due, and isn’t overdue the day after', () => {
  const skip = [change('2026-12-07', { skip: true })];
  expect(on('2026-12-07', skip)).toEqual([]);
  expect(on('2026-12-08', skip)).toEqual([]);
  // The next Monday is as usual
  expect(on('2026-12-14', skip)).toHaveLength(1);
});

test('a moved Monday shows on its new day instead, and its check-off still counts for the Monday', () => {
  const moved = [change('2026-12-07', { moveTo: '2026-12-09' })];
  expect(on('2026-12-07', moved)).toEqual([]);
  const [x] = on('2026-12-09', moved);
  expect(x).toMatchObject({ day: '2026-12-07', done: null });
  const done: TaskDone[] = [{ task: 'trash', day: '2026-12-07', at: '2026-12-09T20:00:00Z', by: 'john' }];
  expect(on('2026-12-09', moved, done)[0].done).toMatchObject({ day: '2026-12-07' });
  // Moved to later in the week: on Tuesday it isn't missed yet
  expect(on('2026-12-08', moved)).toEqual([]);
});

test('one Monday can be someone else’s, at another part of the day; the task itself is unchanged', () => {
  const mary = [change('2026-12-14', { who: 'mary', slot: 'morning' })];
  const [x] = on('2026-12-14', mary);
  expect(x.task).toMatchObject({ who: 'mary', slot: 'morning', title: 'Trash out', emoji: '🗑️' });
  expect(x.change).toMatchObject({ who: 'mary' });
  expect(weekly.who).toBe('john');
  expect(on('2026-12-21', mary)[0].task.who).toBe('john');
});

test('the next due day passes over skipped Mondays and lands on a moved one’s new day', () => {
  const today = '2026-12-08';
  // (Monday the 7th was done, so nothing is overdue)
  const done: TaskDone[] = [{ task: 'trash', day: '2026-12-07', at: '2026-12-07T20:00:00Z', by: 'john' }];
  expect(nextDue(weekly, done, today, [change('2026-12-14', { skip: true })]).day).toBe('2026-12-21');
  expect(nextDue(weekly, done, today, [change('2026-12-14', { moveTo: '2026-12-16' })]).day).toBe('2026-12-16');
});

test('reminders follow the occurrence: its own time and people, none when skipped, on the day moved to', () => {
  const TZ = 'America/Chicago'; // UTC-6 in December
  const at = (local: string) => new Date(local + '-06:00');
  // Usual: 6 PM Monday, to John
  expect(dueReminders([weekly], [], 'john', TZ, at('2026-12-07T18:02:00'))).toHaveLength(1);
  // This Monday: Mary's, at 7 PM
  const mary = [change('2026-12-07', { who: 'mary', remind: '19:00', notify: ['mary'] })];
  expect(dueReminders([weekly], [], 'john', TZ, at('2026-12-07T18:02:00'), mary)).toHaveLength(0);
  expect(dueReminders([weekly], [], 'mary', TZ, at('2026-12-07T19:02:00'), mary)).toEqual([
    { task: expect.objectContaining({ who: 'mary', remind: '19:00' }), day: '2026-12-07' },
  ]);
  // Skipped: nothing
  expect(
    dueReminders([weekly], [], 'john', TZ, at('2026-12-07T18:02:00'), [change('2026-12-07', { skip: true })]),
  ).toHaveLength(0);
  // Moved to Wednesday: reminds Wednesday, for Monday's occurrence
  const moved = [change('2026-12-07', { moveTo: '2026-12-09' })];
  expect(dueReminders([weekly], [], 'john', TZ, at('2026-12-07T18:02:00'), moved)).toHaveLength(0);
  expect(dueReminders([weekly], [], 'john', TZ, at('2026-12-09T18:02:00'), moved)).toEqual([
    { task: expect.anything(), day: '2026-12-07' },
  ]);
});

test('"Move all to today": a missed Monday moved to today shows today, not overdue', () => {
  // Missed Monday the 7th; seen on Thursday the 10th it's overdue
  const [late] = on('2026-12-10', []);
  expect(late).toMatchObject({ day: '2026-12-07', overdue: true });
  // Moved to today (moveToToday gives that occurrence moveTo: today)
  const moved = [change('2026-12-07', { moveTo: '2026-12-10' })];
  const [x] = on('2026-12-10', moved);
  expect(x).toMatchObject({ day: '2026-12-07', overdue: false });
  // Checking it off then counts for that Monday, and it's gone the next day
  const done = [{ task: 'trash', day: '2026-12-07', at: '2026-12-10T18:00:00Z', by: null }];
  expect(on('2026-12-11', moved, done, '2026-12-11')).toEqual([]);
});

test('"Move all to today": one that repeats from when it’s done counts as due today, not overdue', () => {
  const t: Task = {
    ...weekly,
    id: 'filter',
    repeat: { kind: 'afterDone', every: 1, unit: 'week', start: '2026-11-01' },
  };
  const done = [{ task: 'filter', day: '2026-11-25', at: '2026-11-25T12:00:00Z', by: null }];
  // Due Dec 2, seen Dec 10: overdue, until that due day is moved to today
  expect(dueOn([t], done, '2026-12-10', '2026-12-10')[0]).toMatchObject({ overdue: true });
  const moved: TaskChange[] = [{ task: 'filter', day: '2026-12-02', moveTo: '2026-12-10' }];
  expect(dueOn([t], done, '2026-12-10', '2026-12-10', moved)[0]).toMatchObject({ day: '2026-12-10', overdue: false });
});
