// Tests for src/data/chores.ts: how worn each chore is, and each room
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { byWear, choreState, groupChores, roomStates } from '../src/data/chores.ts';
import { stepsDone } from '../src/data/tasks.ts';
import type { Room, Task, TaskDone } from '../src/data/types.ts';
import type { Repeat } from '../src/lib/repeat.ts';

const chore = (id: string, repeat: Repeat | null, extra: Partial<Task> = {}): Task => ({
  id,
  title: id,
  emoji: '',
  who: 'any',
  repeat,
  due: null,
  slot: 'anytime',
  time: null,
  habit: false,
  onCalendar: false,
  remind: null,
  notify: [],
  listId: null,
  listItemId: null,
  created: '2026-11-01T00:00:00Z',
  room: 'living',
  ...extra,
});
/** Done for `day`, checked off at noon local time that day (or on `on`) */
const done = (task: string, day: string, on = day): TaskDone => ({
  task,
  day,
  at: new Date(`${on}T12:00:00`).toISOString(),
  by: null,
});
const TODAY = '2026-12-09'; // a Wednesday
const every = (n: number): Repeat => ({ kind: 'afterDone', every: n, unit: 'day', start: '2026-11-01' });

test('after it’s done: clean, then building up past halfway, then due', () => {
  const t = chore('table', every(4));
  assert.equal(choreState(t, [done('table', TODAY)], TODAY).wear, 'clean');
  assert.equal(choreState(t, [done('table', '2026-12-08')], TODAY).wear, 'clean'); // 1 of 4 days
  assert.equal(choreState(t, [done('table', '2026-12-07')], TODAY).wear, 'building'); // 2 of 4
  const due = choreState(t, [done('table', '2026-12-05')], TODAY);
  assert.equal(due.wear, 'due');
  assert.equal(due.day, TODAY);
  // Overdue sorts ahead of just due
  assert.ok(choreState(t, [done('table', '2026-12-01')], TODAY).progress > due.progress);
  // Never done
  assert.equal(choreState(t, [], TODAY).wear, 'due');
});

test('a calendar repeat wears from when it was last done toward its next due day', () => {
  // Every Saturday; done last Saturday (Dec 5), next is Dec 12: 4 of 7 days gone
  const t = chore('windows', { kind: 'weekly', days: [6], start: '2026-11-01' });
  const s = choreState(t, [done('windows', '2026-12-05')], TODAY);
  assert.equal(s.wear, 'building');
  assert.equal(s.day, '2026-12-12'); // checking it off now counts for Saturday
  // Done early for Saturday: clean, and the next one after that is what counts
  const early = choreState(t, [done('windows', '2026-12-05'), done('windows', '2026-12-12', TODAY)], TODAY);
  assert.equal(early.wear, 'clean');
  assert.equal(early.day, '2026-12-19');
  // Due today and not done
  const sat = choreState(t, [done('windows', '2026-12-05')], '2026-12-12');
  assert.equal(sat.wear, 'due');
});

test('times a week: due once the days left are only enough', () => {
  const t = chore('vacuum', { kind: 'perWeek', times: 3, start: '2026-11-01' });
  // Wednesday, done once this week: 2 to go, 5 days left
  assert.equal(choreState(t, [done('vacuum', '2026-12-07')], TODAY).wear, 'clean');
  // Saturday, still 2 to go and 2 days left
  assert.equal(choreState(t, [done('vacuum', '2026-12-07')], '2026-12-12').wear, 'due');
  // Done three times: clean for the rest of the week
  const three = ['2026-12-07', '2026-12-08', TODAY].map((d) => done('vacuum', d));
  assert.equal(choreState(t, three, TODAY).wear, 'clean');
});

test('rooms take their most worn chore, and the most worn rooms come first', () => {
  const rooms: Room[] = [
    { id: 'kitchen', name: 'Kitchen', emoji: '🍳' },
    { id: 'living', name: 'Living room', emoji: '🛋️' },
    { id: 'bath', name: 'Bathroom', emoji: '🛁' },
  ];
  const tasks = [
    chore('counters', every(2), { room: 'kitchen' }),
    chore('vacuum', every(1), { room: 'living' }),
    chore('table', every(4), { room: 'living' }),
    chore('tub', every(10), { room: 'bath' }),
  ];
  const doneBy = new Map([
    ['counters', [done('counters', TODAY)]],
    ['vacuum', [done('vacuum', '2026-12-07')]],
    ['table', [done('table', TODAY)]],
    ['tub', [done('tub', '2026-12-03')]],
  ]);
  const states = roomStates(rooms, tasks, doneBy, new Map(), TODAY);
  assert.deepEqual(
    states.map((s) => [s.room.id, s.wear]),
    [
      ['kitchen', 'clean'],
      ['living', 'due'],
      ['bath', 'building'],
    ],
  );
  // The living room's vacuuming is listed before the table
  assert.deepEqual(
    states[1].chores.map((c) => c.task.id),
    ['vacuum', 'table'],
  );
  assert.deepEqual(
    byWear(states).map((s) => s.room.id),
    ['living', 'bath', 'kitchen'],
  );
});

test('the day’s list groups a room’s chores where its first one was, when it has two or more', () => {
  const rooms: Room[] = [
    { id: 'living', name: 'Living room', emoji: '🛋️' },
    { id: 'kitchen', name: 'Kitchen', emoji: '🍳' },
  ];
  const item = (id: string, room?: string) => ({
    task: chore(id, null, { room: room ?? null }),
    day: TODAY,
    done: null,
    overdue: false,
  });
  const rows = groupChores(
    [item('call'), item('vacuum', 'living'), item('counters', 'kitchen'), item('table', 'living'), item('email')],
    rooms,
  );
  assert.deepEqual(
    rows.map((r) => ('room' in r ? `${r.room.id}:${r.items.map((x) => x.task.id).join('+')}` : r.item.task.id)),
    ['call', 'living:vacuum+table', 'counters', 'email'],
  );
  // A room that's been deleted: its chores are just tasks
  assert.equal(groupChores([item('a', 'gone'), item('b', 'gone')], rooms).length, 2);
});

test('steps: all done once the task is, otherwise the ones checked off for that day', () => {
  const t = chore('bedtime', null, {
    steps: [
      { id: 'bath', title: 'Bath' },
      { id: 'teeth', title: 'Teeth' },
    ],
  });
  const rows = [
    { task: 'bedtime', step: 'bath', day: TODAY },
    { task: 'bedtime', step: 'teeth', day: '2026-12-08' }, // another day's
    { task: 'bedtime', step: 'gone', day: TODAY }, // a step since deleted
    { task: 'other', step: 'teeth', day: TODAY },
  ];
  assert.deepEqual([...stepsDone(t, TODAY, false, rows)], ['bath']);
  assert.deepEqual([...stepsDone(t, TODAY, true, rows)].sort(), ['bath', 'teeth']);
});
