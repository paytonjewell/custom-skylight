import { patch } from '../lib/list';
import { api } from './api';
import { withEvents } from './calendar';
import { refreshEvents, saveEvent } from './calendarSync';
import { dataStore } from './store';
import type { Calendar, CalendarChange, EventChange, EventRecord } from './types';

const set = dataStore.set;

// Google Calendar events: the local copy changes at once, then the change is sent to Google through
// the Worker (src/data/calendarSync.ts), one at a time and in order.
export type EventFields = Omit<EventRecord, 'id' | 'recurring'>;

/** An id Google accepts for a new event (base32hex: 0–9, a–v) */
function newEventId(): string {
  const digits = '0123456789abcdefghijklmnopqrstuv';
  return Array.from(crypto.getRandomValues(new Uint8Array(26)), (b) => digits[b % 32]).join('');
}
const setRecords = (change: (list: EventRecord[]) => EventRecord[]) =>
  set((d) => withEvents({ ...d, eventRecords: change(d.eventRecords) }));
const same = (a: EventRecord) => (b: EventRecord) => a.calendar === b.calendar && a.id === b.id;
/**
 * Events that came back under a new id when a delete was undone (Google wouldn't restore the old one).
 * Changes queued before the restore finished still name the old id, so they look it up when they're sent.
 */
const renamed = new Map<string, string>();
const idNow = (r: EventRecord) => renamed.get(`${r.calendar}/${r.id}`) ?? r.id;

/**
 * Add an event; `recurrence` (an RRULE, src/lib/rrule.ts) makes it repeat. Until Google has made the
 * occurrences, the first one shows; then the events are loaded again with all of them.
 */
export function addCalEvent(f: EventFields, recurrence?: string): EventRecord {
  const r: EventRecord = { ...f, id: newEventId(), recurring: !!recurrence };
  setRecords((list) => [...list, r]);
  saveEvent(() => api.addEvent(r, recurrence), { refreshAfter: !!recurrence });
  return r;
}
/** Change an event (times change together; `calendar` moves it) */
export function editCalEvent(r: EventRecord, p: EventChange): void {
  setRecords((list) => list.map((x) => (same(r)(x) ? { ...x, ...p } : x)));
  saveEvent(() => api.editEvent(r.calendar, idNow(r), p));
}
/**
 * Make a one-off event repeat (`recurrence`: an RRULE), with any other changes. The events are loaded
 * again afterwards, with the occurrences Google made.
 */
export function repeatCalEvent(r: EventRecord, p: EventChange, recurrence: string): void {
  setRecords((list) => list.map((x) => (same(r)(x) ? { ...x, ...p, recurring: true } : x)));
  saveEvent(() => api.editEvent(r.calendar, idNow(r), p, recurrence), { refreshAfter: true });
}
/**
 * Change every occurrence of a repeating event, from one of them (`r`). Times move the whole series
 * by as much as `r` moved; `recurrence` (an RRULE) changes how it repeats. The events are loaded
 * again afterwards, since every occurrence changes.
 */
export function editCalSeries(r: EventRecord, p: EventChange, recurrence?: string): void {
  const series = r.series;
  if (!series) {
    editCalEvent(r, p);
    return;
  }
  const { start, end, allDay, ...rest } = p;
  // At once: everything but the times (each occurrence moves by the same amount; they come back with the reload)
  setRecords((list) => list.map((x) => (x.calendar === r.calendar && x.series === series ? { ...x, ...rest } : x)));
  saveEvent(() => api.editSeries(r.calendar, series, p, r.start, recurrence), { refreshAfter: true });
}
/** Delete every occurrence of a repeating event */
export function deleteCalSeries(r: EventRecord): void {
  const series = r.series;
  if (!series) {
    deleteCalEvent(r);
    return;
  }
  setRecords((list) => list.filter((x) => !(x.calendar === r.calendar && x.series === series)));
  saveEvent(() => api.deleteEvent(r.calendar, series), { refreshAfter: true });
}
export function deleteCalEvent(r: EventRecord): void {
  setRecords((list) => list.filter((x) => !same(r)(x)));
  saveEvent(() => api.deleteEvent(r.calendar, idNow(r)));
}
/** Undo a delete */
export function restoreCalEvent(r: EventRecord): void {
  setRecords((list) => [...list.filter((x) => !same(r)(x)), r]);
  saveEvent(() =>
    api.restoreEvent(r, newEventId()).then((back) => {
      if (!back) {
        void refreshEvents();
        return;
      }
      if (back.id !== r.id) renamed.set(`${r.calendar}/${r.id}`, back.id);
      setRecords((list) => [...list.filter((x) => !same(r)(x) && !same(back)(x)), back]);
    }),
  );
}
/** Show or hide a Google calendar, say whose it is, its colour, or make it where new events go */
export function setCalendar(id: string, p: CalendarChange): void {
  set((d) => {
    const cals = p.isDefault ? d.calendars.map((c) => ({ ...c, isDefault: false })) : d.calendars;
    return withEvents({ ...d, calendars: patch<Calendar>(cals, id, p) });
  });
  // Shown: the Worker fetches its events first, so load them after
  saveEvent(() => api.editCalendar(id, p), { refreshAfter: p.shown });
}
