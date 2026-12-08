// Chores: tasks with a room (the House screen). Each one wears as time passes since it was last done,
// from clean to building up to due, and a room is as worn as its most worn chore. Pure functions.
//
// How worn a chore is (`progress`, 0 = just done, 1 = due):
// - "N days after it's done" repeats: days since it was done, against days until it's next due
// - repeats that follow the calendar (every Tuesday): how far along it is from when it was last done
//   (or its last due day, if that's later) to its next due day that isn't done yet
// - so many times a week: times still to do against days left in the week (due once every day is needed)
// - one-offs: due once their day comes (or straight away, undated), clean once done
// A chore never done is due.
import { dayDiff, dayOf, dueAfter, endedBy, mondayOf, nextOccurrence, prevOccurrence, shiftDay } from '../lib/repeat';
import { doneInWeek, dueItem, type DueItem } from './tasks';
import type { Room, Task, TaskChange, TaskDone } from './types';

export type Wear = 'clean' | 'building' | 'due';

/** How worn one chore is */
export interface ChoreState {
  task: Task;
  /** 0 just done, 1 due (it can go past 1: overdue) */
  progress: number;
  wear: Wear;
  /** The day it was last done (when it was checked off, local), or null if never */
  last: string | null;
  /** The due day checking it off now counts for: today's (or an overdue one's), else the next one */
  day: string;
}

/** A room and its chores, most worn first */
export interface RoomState {
  room: Room;
  chores: ChoreState[];
  /** The most worn chore's (clean when it has none) */
  wear: Wear;
}

const wearOf = (progress: number): Wear => (progress >= 1 ? 'due' : progress >= 0.5 ? 'building' : 'clean');
const RANK: Record<Wear, number> = { clean: 0, building: 1, due: 2 };

/** The day a completion was checked off (local time) */
const checkedOn = (r: TaskDone) => dayOf(new Date(r.at));
/** The latest day among completions, by `key` */
const latest = (rows: TaskDone[], key: (r: TaskDone) => string) =>
  rows.reduce<string | null>((a, r) => (!a || key(r) > a ? key(r) : a), null);

export function choreState(t: Task, rows: TaskDone[], today: string, changes: TaskChange[] = []): ChoreState {
  const r = t.repeat;
  const last = latest(rows, checkedOn);
  const state = (progress: number, day: string): ChoreState => ({
    task: t,
    progress,
    wear: wearOf(progress),
    last,
    day,
  });
  // Measured against its real due day, so one overdue longer sorts first
  if (r?.kind === 'afterDone' && !endedBy(r, today))
    return state(ratio(dueAfter(r, latest(rows, (x) => x.day) ?? undefined)), today);

  // Due (or overdue) today and not done: due, whatever the rule (so many times a week shows every day
  // until it's done enough, so that's worked out below instead)
  const now = dueItem(t, rows, today, today, changes);
  if (now && !now.done && r?.kind !== 'perWeek') return state(Math.max(1, ratio(now.day)), now.day);

  // A one-off: clean once done; otherwise waiting for its day
  if (!r) return state(0, t.due ?? today);
  if (endedBy(r, today)) return state(0, today);

  if (r.kind === 'perWeek') {
    const left = r.times - doneInWeek(rows, today);
    if (left <= 0) return state(0, today);
    // Times still to do against days left this week (today included): due once every day left is needed
    const days = 7 - dayDiff(mondayOf(today), today);
    return state(Math.min(1, left / days), today);
  }

  // Follows the calendar: the next due day that isn't done yet
  let next: string | null = shiftDay(today, 1);
  for (let i = 0; i < 400 && next; i++) {
    next = nextOccurrence(r, next);
    if (!next || !rows.some((x) => x.day === next)) break;
    next = shiftDay(next, 1);
  }
  if (!next) return state(0, today);
  return state(ratio(next), next);

  /** Days since it was last done (or since its last due day, if later) against days from then to `due` */
  function ratio(due: string): number {
    if (!last) return 1;
    const prev = r && r.kind !== 'afterDone' && r.kind !== 'perWeek' ? prevOccurrence(r, today) : null;
    const from = prev && prev > last ? prev : last;
    const span = dayDiff(from, due);
    return span <= 0 ? 1 : Math.max(0, dayDiff(from, today) / span);
  }
}

/** Each room with its chores (most worn first), in the rooms' own order */
export function roomStates(
  rooms: Room[],
  tasks: Task[],
  doneBy: Map<string, TaskDone[]>,
  changesBy: Map<string, TaskChange[]>,
  today: string,
): RoomState[] {
  return rooms.map((room) => {
    const chores = tasks
      .filter((t) => t.room === room.id)
      .map((t) => choreState(t, doneBy.get(t.id) ?? [], today, changesBy.get(t.id)))
      .sort((a, b) => b.progress - a.progress || a.task.title.localeCompare(b.task.title));
    const wear = chores.reduce<Wear>((w, c) => (RANK[c.wear] > RANK[w] ? c.wear : w), 'clean');
    return { room, chores, wear };
  });
}

/** Rooms in the order the House screen shows them: the most worn first (keeping their order otherwise) */
export const byWear = (states: RoomState[]): RoomState[] =>
  states
    .map((s, i) => ({ s, i }))
    .sort((a, b) => RANK[b.s.wear] - RANK[a.s.wear] || a.i - b.i)
    .map(({ s }) => s);

/** A row in the day's list: a task, or a room's chores together */
export type ListRow = { item: DueItem } | { room: Room; items: DueItem[] };

/**
 * The day's rows with chores grouped by room: a room with two or more chores in the list becomes one
 * row, where its first chore would be; a room with just one keeps it on its own row
 */
export function groupChores(items: DueItem[], rooms: Room[]): ListRow[] {
  const byRoom = new Map<string, DueItem[]>();
  for (const x of items) {
    const id = x.task.room;
    if (id && rooms.some((r) => r.id === id)) byRoom.set(id, [...(byRoom.get(id) ?? []), x]);
  }
  const placed = new Set<string>();
  return items.flatMap((x): ListRow[] => {
    const id = x.task.room;
    const together = id ? byRoom.get(id) : undefined;
    if (!id || !together || together.length < 2) return [{ item: x }];
    if (placed.has(id)) return [];
    placed.add(id);
    return [{ room: rooms.find((r) => r.id === id)!, items: together }];
  });
}

/**
 * What a room's wear says on its card. Gentle on purpose: a chore that's due is ready, not late, and
 * nothing turns red (that just makes it easier to look away)
 */
export const ROOM_WORDS: Record<Wear, string> = { clean: 'Fresh', building: 'Getting there', due: 'Ready for a tidy' };
