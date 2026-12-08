// Tests for event reminders in worker/push.ts: when each goes out (all day: by the phone's own
// midnight), to whose phones, and what it says
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { dueEventReminders, eventBody, eventRemindAt, zonedMidnight, type EventReminder } from '../worker/push.ts';
import type { Person } from '../src/data/types.ts';

const TZ = 'America/Chicago'; // UTC-6 in December
const people: Person[] = [
  { id: 'john', name: 'John', tone: 1 },
  { id: 'mary', name: 'Mary', tone: 2 },
  { id: 'rex', name: 'Rex', tone: 3, pet: true },
];
const timed = (remind: number, cal: EventReminder['cal'] = { person: 'john', byName: false }): EventReminder => ({
  rec: {
    id: 'ev1',
    calendar: 'cal1',
    title: 'Dentist',
    start: '2026-12-08T21:30:00.000Z', // 3:30 PM in Chicago
    end: '2026-12-08T22:30:00.000Z',
    allDay: false,
    location: 'Dr. Lee',
    notes: '',
    recurring: false,
    remind,
  },
  cal,
});
const allDay = (remind: number): EventReminder => ({
  rec: { ...timed(remind).rec, start: '2026-12-10', end: '2026-12-11', allDay: true, location: '' },
  cal: { person: 'family', byName: false },
});
const at = (iso: string) => new Date(iso);

test('local midnight, either side of a daylight-saving change', () => {
  assert.equal(new Date(zonedMidnight('2026-12-10', TZ)).toISOString(), '2026-12-10T06:00:00.000Z');
  assert.equal(new Date(zonedMidnight('2026-07-04', TZ)).toISOString(), '2026-07-04T05:00:00.000Z');
  // The day clocks go back (Nov 1 2026): midnight was still daylight time
  assert.equal(new Date(zonedMidnight('2026-11-01', TZ)).toISOString(), '2026-11-01T05:00:00.000Z');
});

test('a timed event reminds so many minutes before, within the window, to its people', () => {
  const e = timed(30);
  assert.equal(new Date(eventRemindAt(e.rec, TZ)).toISOString(), '2026-12-08T21:00:00.000Z');
  assert.equal(dueEventReminders([e], people, 'john', TZ, at('2026-12-08T20:59:00Z')).length, 0); // not yet
  assert.equal(dueEventReminders([e], people, 'john', TZ, at('2026-12-08T21:02:00Z')).length, 1);
  assert.equal(dueEventReminders([e], people, 'john', TZ, at('2026-12-08T21:20:00Z')).length, 0); // window passed
  assert.equal(dueEventReminders([e], people, 'mary', TZ, at('2026-12-08T21:02:00Z')).length, 0); // John's event
});

test('family events and ones no one owns go to everyone', () => {
  const fam = timed(30, { person: 'family', byName: false });
  const none = timed(30, { person: 'none', byName: false });
  const when = at('2026-12-08T21:02:00Z');
  assert.equal(dueEventReminders([fam], people, 'mary', TZ, when).length, 1);
  assert.equal(dueEventReminders([none], people, 'mary', TZ, when).length, 1);
  // Names in the title decide on a calendar that goes by names
  const named = { ...timed(30, { person: 'john', byName: true }), rec: { ...timed(30).rec, title: 'Mary dentist' } };
  assert.equal(dueEventReminders([named], people, 'mary', TZ, when).length, 1);
  assert.equal(dueEventReminders([named], people, 'john', TZ, when).length, 0);
});

test('all-day reminders go by the phone’s own clock', () => {
  // 8 AM that day, Chicago time
  assert.equal(new Date(eventRemindAt(allDay(-480).rec, TZ)).toISOString(), '2026-12-10T14:00:00.000Z');
  // 6 PM the day before
  assert.equal(new Date(eventRemindAt(allDay(360).rec, TZ)).toISOString(), '2026-12-10T00:00:00.000Z');
  assert.equal(dueEventReminders([allDay(-480)], people, 'mary', TZ, at('2026-12-10T14:05:00Z')).length, 1);
});

test('what an event reminder says', () => {
  assert.equal(eventBody(timed(30).rec, TZ, at('2026-12-08T21:00:00Z')), '3:30 PM · in 30 min · Dr. Lee');
  assert.equal(eventBody(timed(120).rec, TZ, at('2026-12-08T19:30:00Z')), '3:30 PM · in 2 hours · Dr. Lee');
  assert.equal(eventBody(timed(0).rec, TZ, at('2026-12-08T21:30:00Z')), '3:30 PM · Dr. Lee');
  assert.equal(eventBody(timed(1440).rec, TZ, at('2026-12-07T21:30:00Z')), '3:30 PM · tomorrow · Dr. Lee');
  assert.equal(eventBody(allDay(360).rec, TZ, at('2026-12-10T00:00:00Z')), 'Tomorrow · all day');
  assert.equal(eventBody(allDay(-480).rec, TZ, at('2026-12-10T14:00:00Z')), 'Today · all day');
});
