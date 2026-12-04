// Repeating calendar events, as Google Calendar takes them: an RFC 5545 RRULE, built from the same rule
// the task editor makes (lib/repeat.ts). Google keeps the repeat and the sync brings back each
// occurrence (worker/google.ts). What only tasks can do (counting from when it's done, moving each
// day by an offset) has no RRULE, so those give null.
import type { Repeat, Weekday } from './repeat';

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
  if (r.kind === 'afterDone' || r.offset) return null;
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
