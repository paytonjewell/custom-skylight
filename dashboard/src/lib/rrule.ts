// Repeating calendar events, as Google Calendar takes them: an RFC 5545 RRULE, built from the same rule
// the task editor makes (lib/repeat.ts). Google keeps the repeat and the sync brings back each
// occurrence (worker/google.ts). What only tasks can do (counting from when it's done, moving each
// day by an offset, so many times a week) has no RRULE, so those give null. fromRRule reads one back
// (one the dashboard made, or the same shapes made in Google Calendar) to change it.
import { weekdayOf, type Repeat, type Weekday } from './repeat';

/** When a repeating event stops: never, after so many times, or after a day ('YYYY-MM-DD', included) */
export type RepeatEnd = { kind: 'never' } | { kind: 'count'; count: number } | { kind: 'until'; day: string };

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
/** Monday first, as the weeks are counted (WKST=MO) */
const monFirst = (a: Weekday, b: Weekday) => ((a + 6) % 7) - ((b + 6) % 7);
const pad = (n: number) => String(n).padStart(2, '0');

/**
 * The RRULE for `r` ending at `end`, or null when Google can't repeat it that way. An all-day event's
 * last day is a date; a timed one's is the end of that day here, in UTC (as RFC 5545 asks).
 */
export function toRRule(r: Repeat, end: RepeatEnd, allDay: boolean): string | null {
  if (r.kind === 'afterDone' || r.kind === 'perWeek' || r.offset) return null;
  const parts: string[] = [];
  switch (r.kind) {
    case 'daily':
      parts.push('FREQ=DAILY');
      break;
    case 'weekly': {
      if (!r.days.length) return null;
      const days = [...r.days].sort(monFirst).map((d) => BYDAY[d]);
      parts.push('FREQ=WEEKLY', 'WKST=MO', 'BYDAY=' + days.join(','));
      break;
    }
    case 'monthly':
      // The 29th–31st fall on the last day of shorter months, as they do for tasks: the latest of the
      // 28th up to that day that the month has
      parts.push(
        'FREQ=MONTHLY',
        r.day > 28
          ? `BYMONTHDAY=${Array.from({ length: r.day - 27 }, (_, i) => 28 + i).join(',')};BYSETPOS=-1`
          : `BYMONTHDAY=${r.day}`,
      );
      break;
    case 'monthlyNth':
      parts.push('FREQ=MONTHLY', `BYDAY=${r.nth}${BYDAY[r.weekday]}`);
      break;
  }
  const every = 'every' in r && r.every && r.every > 1 ? r.every : 1;
  if (every > 1) parts.push(`INTERVAL=${every}`);
  if (end.kind === 'count') parts.push(`COUNT=${Math.max(1, Math.round(end.count))}`);
  if (end.kind === 'until') {
    const [y, m, d] = end.day.split('-').map(Number);
    if (allDay) parts.push(`UNTIL=${end.day.replace(/-/g, '')}`);
    else {
      const t = new Date(y, m - 1, d, 23, 59, 59);
      parts.push(
        `UNTIL=${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}T${pad(t.getUTCHours())}${pad(t.getUTCMinutes())}${pad(t.getUTCSeconds())}Z`,
      );
    }
  }
  return 'RRULE:' + parts.join(';');
}

/**
 * Whether the Worker should pass this on to Google: only the shapes toRRule makes, so nothing else
 * (EXDATE, odd frequencies, huge counts) reaches someone's calendar.
 */
export const RRULE_RE =
  /^RRULE:FREQ=(DAILY|WEEKLY|MONTHLY)(;(WKST=MO|BYDAY=((-1|[1-4])(SU|MO|TU|WE|TH|FR|SA)|(SU|MO|TU|WE|TH|FR|SA)(,(SU|MO|TU|WE|TH|FR|SA)){0,6})|BYMONTHDAY=\d{1,2}(,\d{1,2}){0,3}|BYSETPOS=-1|INTERVAL=\d{1,3}|COUNT=\d{1,3}|UNTIL=\d{8}(T\d{6}Z)?))*$/;

const DAYS = new Map(BYDAY.map((d, i) => [d, i as Weekday]));

/**
 * The repeat and end an RRULE describes, for a series starting on `start` ('YYYY-MM-DD'), or null
 * when it repeats in a way the editor can't show (yearly, several rules, hours…). A timed series'
 * UNTIL is a moment in UTC: its day here is the last day.
 */
export function fromRRule(rrule: string, start: string): { repeat: Repeat; end: RepeatEnd } | null {
  if (!rrule.startsWith('RRULE:')) return null;
  const parts = new Map<string, string>();
  for (const p of rrule.slice(6).split(';')) {
    const [k, v] = p.split('=');
    if (!k || v === undefined || parts.has(k)) return null;
    parts.set(k, v);
  }
  const known = ['FREQ', 'INTERVAL', 'BYDAY', 'BYMONTHDAY', 'BYSETPOS', 'COUNT', 'UNTIL', 'WKST'];
  if ([...parts.keys()].some((k) => !known.includes(k))) return null;
  if (parts.has('WKST') && parts.get('WKST') !== 'MO' && parts.get('WKST') !== 'SU') return null;
  const every = parts.has('INTERVAL') ? Number(parts.get('INTERVAL')) : 1;
  if (!Number.isInteger(every) || every < 1 || every > 365) return null;
  const ev = every > 1 ? { every } : {};
  const byDay = parts.get('BYDAY');
  const byMonthDay = parts.get('BYMONTHDAY');
  const setPos = parts.get('BYSETPOS');
  let repeat: Repeat | null = null;
  switch (parts.get('FREQ')) {
    case 'DAILY':
      if (byDay || byMonthDay || setPos) return null;
      repeat = { kind: 'daily', ...ev, start };
      break;
    case 'WEEKLY': {
      if (byMonthDay || setPos) return null;
      const days = byDay ? byDay.split(',').map((d) => DAYS.get(d)) : [weekdayOf(start)];
      if (days.some((d) => d === undefined)) return null;
      repeat = { kind: 'weekly', days: [...new Set(days as Weekday[])].sort(), ...ev, start };
      break;
    }
    case 'MONTHLY': {
      if (byDay) {
        // The Nth (or last) weekday of every month
        const m = /^(-1|[1-4])(SU|MO|TU|WE|TH|FR|SA)$/.exec(byDay);
        if (!m || byMonthDay || setPos || every > 1) return null;
        repeat = { kind: 'monthlyNth', nth: Number(m[1]) as 1 | 2 | 3 | 4 | -1, weekday: DAYS.get(m[2])!, start };
        break;
      }
      const days = (byMonthDay ?? String(Number(start.slice(8)))).split(',').map(Number);
      if (days.some((d) => !Number.isInteger(d) || d < 1 || d > 31)) return null;
      let day: number;
      if (days.length === 1 && !setPos) day = days[0];
      else {
        // 28,29,…,N;BYSETPOS=-1: the Nth, or the last day of a shorter month
        const run = days.every((d, i) => d === 28 + i);
        if (setPos !== '-1' || !run) return null;
        day = days[days.length - 1];
      }
      repeat = { kind: 'monthly', day, ...ev, start };
      break;
    }
    default:
      return null;
  }
  const count = parts.get('COUNT');
  const until = parts.get('UNTIL');
  if (count && until) return null;
  let end: RepeatEnd = { kind: 'never' };
  if (count) {
    const n = Number(count);
    if (!Number.isInteger(n) || n < 1) return null;
    end = { kind: 'count', count: n };
  } else if (until) {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z?)?$/.exec(until);
    if (!m) return null;
    let day = `${m[1]}-${m[2]}-${m[3]}`;
    if (m[4] !== undefined && until.endsWith('Z')) {
      const t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
      day = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
    }
    end = { kind: 'until', day };
  }
  return { repeat, end };
}
