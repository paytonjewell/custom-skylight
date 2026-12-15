// Translate the picker's choice into the rule each editor saves.
import { dayDiff, describeRepeat, nextOccurrence, nthOccurrence, weekdayOf, type Repeat } from '../../lib/repeat';
import { toRRule, type fromRRule, type RepeatEnd } from '../../lib/rrule';
import { WORKDAYS, type RepeatChoice } from './repeatControls';

function toRepeat(choice: RepeatChoice, start: string, day: string): Repeat | null {
  switch (choice.kind) {
    case 'once':
      return null;
    case 'weekdays':
      return { kind: 'weekly', days: [...WORKDAYS], start };
    case 'weekly':
      return { ...choice, days: choice.days.length ? choice.days : [weekdayOf(day)], start };
    case 'monthlyNth': {
      const { offset, ...rule } = choice;
      return offset ? { ...rule, start, offset } : { ...rule, start };
    }
    case 'afterDone':
      return { ...choice, every: choice.every ?? 1, start };
    case 'daily':
    case 'monthly':
    case 'perWeek':
      return { ...choice, start };
  }
}

export function canEndAfterCount(choice: RepeatChoice): boolean {
  return choice.kind !== 'once' && choice.kind !== 'afterDone' && choice.kind !== 'perWeek';
}

/** ISO days sort chronologically as text. */
export function laterDay(day: string, min: string): string {
  if (day < min) return min;
  return day;
}

/** How a repeat being chosen reads ("Every week on Tuesday"), or null for Once */
export function repeatSummary(choice: RepeatChoice, day: string): string | null {
  const r = toRepeat(choice, day, day);
  return r ? describeRepeat(r) : null;
}

export function taskRepeat(
  choice: RepeatChoice,
  original: Repeat | null,
  today: string,
  end: RepeatEnd,
): Repeat | null {
  const start = original?.start ?? today;
  let rule = toRepeat(choice, start, today);
  // The editor offers offsets for monthly weekdays. Keep an existing offset on the other rule kinds.
  if (original?.offset && rule?.kind === original.kind && rule.kind !== 'monthlyNth') {
    rule = { ...rule, offset: original.offset };
  }
  if (!rule || end.kind === 'never') return rule;
  if (end.kind === 'until') return { ...rule, until: laterDay(end.day, start) };
  const until = canEndAfterCount(choice) ? nthOccurrence(rule, laterDay(today, start), end.count) : null;
  return until ? { ...rule, until } : rule;
}

export type SeriesRepeat = NonNullable<ReturnType<typeof fromRRule>>;
type EventRepeatUpdate =
  | { kind: 'unchanged' }
  | { kind: 'stopping'; rrule: string }
  | { kind: 'repeating'; rrule: string; repeat: Repeat; shift: number };

export function eventRepeat(
  choice: RepeatChoice,
  end: RepeatEnd,
  day: string,
  allDay: boolean,
  original?: SeriesRepeat,
): EventRepeatUpdate {
  const start = original?.repeat.start ?? day;
  const existing = original && toRRule(original.repeat, original.end, allDay);
  if (choice.kind === 'once') {
    const rrule = original && toRRule(original.repeat, { kind: 'until', day }, allDay);
    return rrule && rrule !== existing ? { kind: 'stopping', rrule } : { kind: 'unchanged' };
  }
  const repeat = toRepeat(choice, start, start);
  const clampedEnd = end.kind === 'until' ? { ...end, day: laterDay(end.day, start) } : end;
  const rrule = repeat && toRRule(repeat, clampedEnd, allDay);
  if (!repeat || !rrule || rrule === existing) return { kind: 'unchanged' };
  // Google counts the first event toward COUNT, so start on the first day the rule lands on.
  const first = nextOccurrence(repeat, start);
  return { kind: 'repeating', rrule, repeat, shift: first ? dayDiff(start, first) : 0 };
}
