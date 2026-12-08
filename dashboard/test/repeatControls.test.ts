import { test } from 'vitest';
import assert from 'node:assert/strict';
import { editRepeat, moveRepeatDay, repeatDraft, repeatOption } from '../src/views/tasks/repeatControls';
import { canEndAfterCount, eventRepeat, taskRepeat } from '../src/views/tasks/repeatRules';
import type { Repeat } from '../src/lib/repeat';
import { fromRRule, type RepeatEnd } from '../src/lib/rrule';

const today = '2026-11-17'; // a Tuesday
const start = '2026-10-01';
const never: RepeatEnd = { kind: 'never' };

test('task rules round-trip through the picker', () => {
  const rules: Repeat[] = [
    { kind: 'daily', start },
    { kind: 'daily', every: 3, start, until: '2027-02-01' },
    { kind: 'daily', start, offset: -1 },
    { kind: 'weekly', days: [1, 2, 3, 4, 5], start },
    { kind: 'weekly', days: [2, 6], start },
    { kind: 'weekly', days: [0], every: 2, start },
    { kind: 'monthly', day: 31, start },
    { kind: 'monthly', day: 15, every: 3, start },
    { kind: 'monthlyNth', nth: 1, weekday: 4, offset: -1, start },
    { kind: 'monthlyNth', nth: -1, weekday: 5, start },
    { kind: 'afterDone', every: 1, unit: 'day', start },
    { kind: 'afterDone', every: 1, unit: 'week', start },
    { kind: 'afterDone', every: 1, unit: 'month', start },
    { kind: 'afterDone', every: 2, unit: 'week', start },
    { kind: 'afterDone', every: 6, unit: 'month', start },
    { kind: 'perWeek', times: 4, start },
  ];
  for (const rule of rules) {
    const { choice } = repeatDraft(rule, today);
    const end = rule.until ? { kind: 'until' as const, day: rule.until } : never;
    assert.deepEqual(taskRepeat(choice, rule, today, end), rule, JSON.stringify(rule));
  }
});

test('switching a weekly or monthly task to completion keeps its unit and interval', () => {
  const cases = [
    { rule: { kind: 'weekly', days: [1] }, unit: 'week', every: 1 },
    { rule: { kind: 'monthly', day: 31 }, unit: 'month', every: 1 },
    { rule: { kind: 'weekly', days: [1, 5], every: 3 }, unit: 'week', every: 3 },
    { rule: { kind: 'monthly', day: 15, every: 2 }, unit: 'month', every: 2 },
  ] as const;
  for (const { rule, unit, every } of cases) {
    const original: Repeat = rule.kind === 'weekly' ? { ...rule, days: [...rule.days], start } : { ...rule, start };
    const draft = repeatDraft(original, today);
    const done = editRepeat(draft, { kind: 'basis', value: 'done' });
    assert.deepEqual(taskRepeat(done.choice, original, today, never), { kind: 'afterDone', unit, every, start });
    const due = editRepeat(done, { kind: 'basis', value: 'due' });
    assert.deepEqual(taskRepeat(due.choice, original, today, never), original);
  }
});

test('new tasks default to the current day and new chores can default to completion', () => {
  const once = repeatDraft(null, today);
  assert.deepEqual(once.choice, { kind: 'once' });
  assert.equal(taskRepeat(once.choice, null, today, never), null);
  const weekly = editRepeat(once, { kind: 'select', option: 'weekly' });
  assert.deepEqual(taskRepeat(weekly.choice, null, today, never), { kind: 'weekly', days: [2], start: today });
  const chore = editRepeat(repeatDraft(null, today, 'done'), { kind: 'select', option: 'monthly' });
  assert.deepEqual(taskRepeat(chore.choice, null, today, never), {
    kind: 'afterDone',
    unit: 'month',
    every: 1,
    start: today,
  });
});

test('switching presets remembers custom settings and only applies eligible choices', () => {
  const rule: Repeat = { kind: 'weekly', days: [1, 6], every: 4, start };
  const draft = repeatDraft(rule, today);
  const off = editRepeat(draft, { kind: 'select', option: 'once' });
  const restored = editRepeat(off, { kind: 'select', option: 'custom' });
  assert.equal(repeatOption(restored.choice), 'week');
  assert.deepEqual(taskRepeat(restored.choice, rule, today, never), rule);

  const empty = editRepeat(draft, { kind: 'adjust', choice: { kind: 'weekly', days: [] } });
  assert.deepEqual(taskRepeat(empty.choice, rule, today, never), { kind: 'weekly', days: [2], start });
  const weekdays = editRepeat(draft, { kind: 'select', option: 'weekdays' });
  const done = editRepeat(weekdays, { kind: 'basis', value: 'done' });
  assert.deepEqual(taskRepeat(done.choice, rule, today, never), { kind: 'weekly', days: [1, 2, 3, 4, 5], start });
});

test('moving the event day moves matching defaults and keeps independently chosen days', () => {
  const to = '2026-11-19'; // a Thursday
  const draft = repeatDraft(null, today);
  const weekly = editRepeat(draft, { kind: 'select', option: 'weekly' });
  assert.deepEqual(moveRepeatDay(weekly, today, to).choice, { kind: 'weekly', days: [4] });
  const explicit = editRepeat(weekly, { kind: 'adjust', choice: { kind: 'weekly', days: [2, 6], every: 2 } });
  assert.deepEqual(moveRepeatDay(explicit, today, to).choice, explicit.choice);

  const moved = moveRepeatDay(draft, today, to);
  assert.deepEqual(editRepeat(moved, { kind: 'select', option: 'monthly' }).choice, { kind: 'monthly', day: 19 });
  assert.deepEqual(editRepeat(moved, { kind: 'select', option: 'monthlyNth' }).choice, {
    kind: 'monthlyNth',
    nth: 1,
    weekday: 4,
    offset: 0,
  });
});

test('tasks save a count as the last eligible day and keep explicit stop dates', () => {
  const count: RepeatEnd = { kind: 'count', count: 3 };
  const daily = repeatDraft({ kind: 'daily', start }, today).choice;
  assert.equal(taskRepeat(daily, { kind: 'daily', start }, today, count)?.until, '2026-11-19');
  const future = { kind: 'daily', start: '2026-12-01' } as const;
  assert.equal(taskRepeat(daily, future, today, count)?.until, '2026-12-03');
  assert.equal(taskRepeat(daily, future, today, { kind: 'until', day: today })?.until, '2026-12-01');
  const completion = repeatDraft({ kind: 'afterDone', every: 1, unit: 'day', start }, today).choice;
  assert.equal(canEndAfterCount(completion), false);
  assert.equal(taskRepeat(completion, null, today, count)?.until, undefined);
  const perWeek = repeatDraft({ kind: 'perWeek', times: 3, start }, today).choice;
  assert.equal(canEndAfterCount(perWeek), false);
  assert.equal(taskRepeat(perWeek, null, today, count)?.until, undefined);
});

test('Google rules round-trip with their end and an unchanged series keeps its existing RRULE', () => {
  const rules = [
    'RRULE:FREQ=DAILY;INTERVAL=3;COUNT=5',
    'RRULE:FREQ=WEEKLY;WKST=MO;BYDAY=MO,TU,WE,TH,FR',
    'RRULE:FREQ=WEEKLY;WKST=MO;BYDAY=TU,SA;INTERVAL=2;UNTIL=20261201',
    'RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1;INTERVAL=2;COUNT=5',
    'RRULE:FREQ=MONTHLY;BYDAY=-1FR;UNTIL=20261202T055959Z',
  ];
  for (const rrule of rules) {
    const original = fromRRule(rrule, start);
    assert.ok(original);
    const { choice } = repeatDraft(original.repeat, today);
    const allDay = !rrule.endsWith('Z');
    const recreated = eventRepeat(choice, original.end, start, allDay);
    assert.equal(recreated.kind, 'repeating');
    assert.equal(recreated.rrule, rrule);
    assert.deepEqual(eventRepeat(choice, original.end, today, allDay, original), { kind: 'unchanged' });
  }
});

test('Google aligns the first occurrence, preserves task-only exclusions, and can end a series at the edited event', () => {
  const original = fromRRule('RRULE:FREQ=WEEKLY;WKST=MO;BYDAY=TU', start);
  assert.ok(original);
  const { choice } = repeatDraft(original.repeat, today);
  const result = eventRepeat(choice, { kind: 'count', count: 3 }, start, true);
  assert.equal(result.kind, 'repeating');
  assert.equal(result.shift, 5); // Thursday to Tuesday
  assert.deepEqual(eventRepeat({ kind: 'once' }, never, today, true, original), {
    kind: 'stopping',
    rrule: 'RRULE:FREQ=WEEKLY;WKST=MO;BYDAY=TU;UNTIL=20261117',
  });
  assert.deepEqual(eventRepeat({ kind: 'afterDone', unit: 'week' }, never, today, true), { kind: 'unchanged' });
  assert.deepEqual(eventRepeat({ kind: 'perWeek', times: 3 }, never, today, true), { kind: 'unchanged' });
  assert.deepEqual(eventRepeat({ kind: 'monthlyNth', nth: 1, weekday: 2, offset: -1 }, never, today, true), {
    kind: 'unchanged',
  });
});
