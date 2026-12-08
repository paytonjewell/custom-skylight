// The active choice describes the rule. Remembered controls are only used when switching choices.
import { weekdayOf, type Repeat, type Unit, type Weekday } from '../../lib/repeat';

type RuleFields<K extends Repeat['kind']> = Omit<Extract<Repeat, { kind: K }>, 'start' | 'until' | 'offset'>;
type IntervalChoice =
  | RuleFields<'daily'>
  | RuleFields<'weekly'>
  | RuleFields<'monthly'>
  | { kind: 'afterDone'; unit: Unit; every?: number };
type MonthlyNthChoice = RuleFields<'monthlyNth'> & { offset: number };

export type RepeatChoice =
  | { kind: 'once' }
  | { kind: 'weekdays' }
  | IntervalChoice
  | MonthlyNthChoice
  | RuleFields<'perWeek'>;

type Preset = 'once' | 'weekdays' | 'daily' | 'weekly' | 'monthly';
type Custom = Unit | 'monthlyNth' | 'perWeek';
type Basis = 'due' | 'done';
type Option = Preset | Custom;

interface Remembered {
  basis: Basis;
  custom: Custom;
  every: number;
  days: Weekday[];
  monthDay: number;
  nth: MonthlyNthChoice;
  times: number;
}

export interface RepeatDraft {
  choice: RepeatChoice;
  remembered: Remembered;
}

export type RepeatEdit =
  | { kind: 'select'; option: Option | 'custom' }
  | { kind: 'basis'; value: Basis }
  | { kind: 'adjust'; choice: RepeatChoice };

const PRESET = { day: 'daily', week: 'weekly', month: 'monthly' } as const;
const UNIT = { daily: 'day', weekly: 'week', monthly: 'month' } as const;
export const WORKDAYS: readonly Weekday[] = [1, 2, 3, 4, 5];

export function canChangeRepeatBasis(choice: RepeatChoice): choice is IntervalChoice {
  return (
    choice.kind === 'daily' || choice.kind === 'weekly' || choice.kind === 'monthly' || choice.kind === 'afterDone'
  );
}

export function repeatOption(choice: RepeatChoice): Option {
  if (!canChangeRepeatBasis(choice)) return choice.kind;
  const unit = choice.kind === 'afterDone' ? choice.unit : UNIT[choice.kind];
  return choice.every === undefined ? PRESET[unit] : unit;
}

export function isCustomRepeat(option: Option): option is Custom {
  return option === 'day' || option === 'week' || option === 'month' || option === 'monthlyNth' || option === 'perWeek';
}

function choiceFromRule(rule: Repeat | null): RepeatChoice {
  if (!rule) return { kind: 'once' };
  const interval = 'every' in rule ? rule.every : undefined;
  const every = interval !== undefined && interval > 1 ? { every: interval } : {};
  switch (rule.kind) {
    case 'daily':
      return { kind: 'daily', ...every };
    case 'weekly':
      if (!every.every && rule.days.length === WORKDAYS.length && WORKDAYS.every((day) => rule.days.includes(day))) {
        return { kind: 'weekdays' };
      }
      return { kind: 'weekly', days: rule.days, ...every };
    case 'monthly':
      return { kind: 'monthly', day: rule.day, ...every };
    case 'monthlyNth':
      return { kind: 'monthlyNth', nth: rule.nth, weekday: rule.weekday, offset: rule.offset ?? 0 };
    case 'perWeek':
      return { kind: 'perWeek', times: rule.times };
    case 'afterDone':
      return { kind: 'afterDone', unit: rule.unit, ...every };
  }
}

export function repeatDraft(rule: Repeat | null, day: string, defaultBasis: Basis = 'due'): RepeatDraft {
  const weekday = weekdayOf(day);
  const choice = choiceFromRule(rule);
  return {
    choice,
    remembered: {
      basis: rule?.kind === 'afterDone' ? 'done' : defaultBasis,
      custom: rule?.kind === 'afterDone' ? rule.unit : 'day',
      every: 2,
      days: choice.kind === 'weekdays' ? [...WORKDAYS] : [weekday],
      monthDay: Number(day.slice(8)),
      nth: { kind: 'monthlyNth', nth: 1, weekday, offset: 0 },
      times: 3,
    },
  };
}

function remember({ choice, remembered }: RepeatDraft): Remembered {
  const option = repeatOption(choice);
  return {
    ...remembered,
    custom: isCustomRepeat(option) ? option : remembered.custom,
    every: 'every' in choice ? (choice.every ?? remembered.every) : remembered.every,
    days: choice.kind === 'weekly' ? choice.days : remembered.days,
    monthDay: choice.kind === 'monthly' ? choice.day : remembered.monthDay,
    nth: choice.kind === 'monthlyNth' ? choice : remembered.nth,
    times: choice.kind === 'perWeek' ? choice.times : remembered.times,
  };
}

function intervalChoice(unit: Unit, every: number | undefined, remembered: Remembered): IntervalChoice {
  const interval = every === undefined ? {} : { every };
  if (remembered.basis === 'done') return { kind: 'afterDone', unit, ...interval };
  switch (unit) {
    case 'day':
      return { kind: 'daily', ...interval };
    case 'week':
      return { kind: 'weekly', days: remembered.days, ...interval };
    case 'month':
      return { kind: 'monthly', day: remembered.monthDay, ...interval };
  }
}

function select(option: Option, remembered: Remembered): RepeatChoice {
  switch (option) {
    case 'once':
    case 'weekdays':
      return { kind: option };
    case 'daily':
    case 'weekly':
    case 'monthly':
      return intervalChoice(UNIT[option], undefined, remembered);
    case 'day':
    case 'week':
    case 'month':
      return intervalChoice(option, remembered.every, remembered);
    case 'monthlyNth':
      return remembered.nth;
    case 'perWeek':
      return { kind: 'perWeek', times: remembered.times };
  }
}

export function editRepeat(draft: RepeatDraft, edit: RepeatEdit): RepeatDraft {
  switch (edit.kind) {
    case 'adjust':
      return { ...draft, choice: edit.choice };
    case 'select': {
      const remembered = remember(draft);
      return { choice: select(edit.option === 'custom' ? remembered.custom : edit.option, remembered), remembered };
    }
    case 'basis': {
      if (!canChangeRepeatBasis(draft.choice)) return draft;
      const remembered = { ...remember(draft), basis: edit.value };
      return { choice: select(repeatOption(draft.choice), remembered), remembered };
    }
  }
}

/** Follow a moved event date when a weekday or day of the month still matches the old date. */
export function moveRepeatDay(draft: RepeatDraft, from: string, to: string): RepeatDraft {
  const remembered = remember(draft);
  const oldWeekday = weekdayOf(from);
  const newWeekday = weekdayOf(to);
  if (remembered.days.length === 1 && remembered.days[0] === oldWeekday) remembered.days = [newWeekday];
  if (remembered.monthDay === Number(from.slice(8))) remembered.monthDay = Number(to.slice(8));
  if (remembered.nth.weekday === oldWeekday) remembered.nth = { ...remembered.nth, weekday: newWeekday };
  return { choice: select(repeatOption(draft.choice), remembered), remembered };
}
