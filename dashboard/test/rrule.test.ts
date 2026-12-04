// Repeating calendar events (src/lib/rrule.ts): the task editor's rules as Google's RRULEs
import { describe, expect, test } from 'vitest';
import { RRULE_RE, toRRule } from '../src/lib/rrule';
import type { Repeat } from '../src/lib/repeat';

const start = '2026-12-07';
const never = { kind: 'never' } as const;
const rule = (r: Repeat, end: Parameters<typeof toRRule>[1] = never, allDay = true) => toRRule(r, end, allDay);

describe('toRRule', () => {
  test('daily, and every few days', () => {
    expect(rule({ kind: 'daily', start })).toBe('RRULE:FREQ=DAILY');
    expect(rule({ kind: 'daily', every: 3, start })).toBe('RRULE:FREQ=DAILY;INTERVAL=3');
  });

  test('weekdays, Monday first, every few weeks', () => {
    expect(rule({ kind: 'weekly', days: [5, 1, 3], start })).toBe('RRULE:FREQ=WEEKLY;WKST=MO;BYDAY=MO,WE,FR');
    expect(rule({ kind: 'weekly', days: [0, 6], every: 2, start })).toBe(
      'RRULE:FREQ=WEEKLY;WKST=MO;BYDAY=SA,SU;INTERVAL=2',
    );
  });

  test('a day of the month; the 29th–31st land on the last day of shorter months', () => {
    expect(rule({ kind: 'monthly', day: 15, start })).toBe('RRULE:FREQ=MONTHLY;BYMONTHDAY=15');
    expect(rule({ kind: 'monthly', day: 31, every: 2, start })).toBe(
      'RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1;INTERVAL=2',
    );
    expect(rule({ kind: 'monthly', day: 29, start })).toBe('RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29;BYSETPOS=-1');
  });

  test('the Nth or last weekday of the month', () => {
    expect(rule({ kind: 'monthlyNth', nth: 2, weekday: 4, start })).toBe('RRULE:FREQ=MONTHLY;BYDAY=2TH');
    expect(rule({ kind: 'monthlyNth', nth: -1, weekday: 5, start })).toBe('RRULE:FREQ=MONTHLY;BYDAY=-1FR');
  });

  test('what only tasks can do has no RRULE', () => {
    expect(rule({ kind: 'afterDone', every: 1, unit: 'week', start })).toBeNull();
    expect(rule({ kind: 'monthlyNth', nth: 1, weekday: 4, offset: -1, start })).toBeNull();
  });

  test('ending after so many times, or on a day (a date all day; a UTC time otherwise)', () => {
    expect(rule({ kind: 'daily', start }, { kind: 'count', count: 10 })).toBe('RRULE:FREQ=DAILY;COUNT=10');
    expect(rule({ kind: 'daily', start }, { kind: 'until', day: '2027-01-31' })).toBe(
      'RRULE:FREQ=DAILY;UNTIL=20270131',
    );
    const timed = rule({ kind: 'daily', start }, { kind: 'until', day: '2027-01-31' }, false)!;
    expect(timed).toMatch(/^RRULE:FREQ=DAILY;UNTIL=\d{8}T\d{6}Z$/);
    // The end of that day here
    const stamp = timed.slice(-16);
    const at = Date.UTC(
      +stamp.slice(0, 4),
      +stamp.slice(4, 6) - 1,
      +stamp.slice(6, 8),
      +stamp.slice(9, 11),
      +stamp.slice(11, 13),
      +stamp.slice(13, 15),
    );
    expect(at).toBe(new Date(2027, 0, 31, 23, 59, 59).getTime());
  });

  test('everything it makes passes the Worker’s check, and other rules don’t', () => {
    const made = [
      rule({ kind: 'daily', every: 3, start }, { kind: 'count', count: 5 }),
      rule({ kind: 'weekly', days: [1, 2, 3, 4, 5], start }),
      rule({ kind: 'monthly', day: 31, every: 2, start }, { kind: 'until', day: '2027-06-01' }, false),
      rule({ kind: 'monthlyNth', nth: -1, weekday: 0, start }),
    ];
    for (const r of made) expect(r).toMatch(RRULE_RE);
    for (const bad of ['RRULE:FREQ=SECONDLY', 'EXDATE:20270101', 'RRULE:FREQ=DAILY;COUNT=99999', 'RRULE:FREQ=DAILY\nX'])
      expect(bad).not.toMatch(RRULE_RE);
  });
});
