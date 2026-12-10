// Tasks and checklists share writes because a list item and its reminders can complete each other.
import { haptic } from '../app/haptics';
import { now as clockNow } from '../lib/clock';
import { insertAt, orderBy, patch } from '../lib/list';
import { dayOf, dueAfter } from '../lib/repeat';
import { api } from './api';
import { dropTitle, saveList, saveTitleSoon } from './listSync';
import { dataStore, newId } from './store';
import { taskMoveEdits, type MoveEdit, type TaskDrop } from './taskMove';
import { saveTask } from './taskSync';
import { stepsDone, type DueItem } from './tasks';
import type { Checklist, Data, ListItem, Room, Task, TaskChange, TaskDone } from './types';

const set = dataStore.set;

// Each change updates the local copy at once, then is saved to the Worker in the background
// (src/data/taskSync.ts), one at a time and in order.
export type TaskFields = Omit<Task, 'id' | 'created'>;

/** A new task */
export function addTask(f: TaskFields): Task {
  const task: Task = { ...f, id: newId(), created: new Date().toISOString() };
  set((d) => ({ ...d, tasks: [...d.tasks, task] }));
  saveTask(() => api.addTask(task));
  return task;
}
/** Change some of a task's settings */
export function editTask(id: string, p: Partial<TaskFields>): void {
  set((d) => ({ ...d, tasks: patch<Task>(d.tasks, id, p) }));
  saveTask(() => api.editTask(id, p));
}
/**
 * Move a dragged task: to someone else, another part of the day, or a new place in its group
 * (`shown`: what's showing in the group it was dropped on, in order). Returns what changed on the
 * task itself (who or slot, for the toast) and an Undo that puts back what each moved task had,
 * or null when the drop changed nothing.
 */
export function moveTaskTo(
  t: Task,
  drop: TaskDrop,
  shown: Task[],
  habitsInline = false,
): { change: MoveEdit; undo: () => void } | null {
  const edits = taskMoveEdits(t, drop, shown, habitsInline);
  if (!edits.size) return null;
  const tasks = dataStore.get().tasks;
  const before = [...edits].map(([id, p]) => {
    const y = tasks.find((z) => z.id === id)!;
    const was: MoveEdit = {};
    for (const k of Object.keys(p) as (keyof MoveEdit)[]) (was as Record<string, unknown>)[k] = y[k] ?? null;
    return [id, was] as const;
  });
  for (const [id, p] of edits) editTask(id, p);
  return {
    change: { who: edits.get(t.id)?.who, slot: edits.get(t.id)?.slot },
    undo: () => {
      for (const [id, p] of before) editTask(id, p);
    },
  };
}
/** Delete a task and its history; returns both, so Undo can bring them back */
export function deleteTask(id: string): { task: Task; done: TaskDone[]; changes: TaskChange[] } | null {
  const d = dataStore.get();
  const task = d.tasks.find((t) => t.id === id);
  if (!task) return null;
  const done = d.taskDone.filter((x) => x.task === id);
  const changes = d.taskChanges.filter((x) => x.task === id);
  set({
    ...d,
    tasks: d.tasks.filter((t) => t.id !== id),
    taskDone: d.taskDone.filter((x) => x.task !== id),
    taskChanges: d.taskChanges.filter((x) => x.task !== id),
  });
  saveTask(() => api.deleteTask(id));
  return { task, done, changes };
}
/** Undo a delete: the task, when it was done, and its occurrences' own changes */
export function restoreTask(task: Task, done: TaskDone[], changes: TaskChange[] = []): void {
  set((d) => ({
    ...d,
    tasks: [...d.tasks.filter((t) => t.id !== task.id), task],
    taskDone: [...d.taskDone, ...done],
    taskChanges: [...d.taskChanges, ...changes],
  }));
  saveTask(() => api.addTask(task, done));
  for (const { task: id, day, ...c } of changes) saveTask(() => api.setTaskChange(id, day, c));
}

export type OccurrenceChange = Omit<TaskChange, 'task' | 'day'>;
/** One occurrence's own change as it stands (without its task and day), or null */
function occurrenceChange(taskId: string, day: string): OccurrenceChange | null {
  const c = dataStore.get().taskChanges.find((x) => x.task === taskId && x.day === day);
  if (!c) return null;
  const { task, day: _day, ...rest } = c;
  return rest;
}
/** Give one occurrence of a repeating task its own change, replacing what it had; null: back to the usual */
export function setTaskChange(taskId: string, day: string, c: OccurrenceChange | null): void {
  const others = (d: Data) => d.taskChanges.filter((x) => !(x.task === taskId && x.day === day));
  if (c && Object.keys(c).length) {
    set((d) => ({ ...d, taskChanges: [...others(d), { ...c, task: taskId, day }] }));
    saveTask(() => api.setTaskChange(taskId, day, c));
  } else {
    set((d) => ({ ...d, taskChanges: others(d) }));
    saveTask(() => api.clearTaskChange(taskId, day));
  }
}
/**
 * Change one occurrence on its own (`day`: the due day it's for), on top of what it already had.
 * Anything set back to the task's own value stops being a change. Returns its change before, for Undo.
 */
export function changeOccurrence(taskId: string, day: string, p: OccurrenceChange): OccurrenceChange | null {
  const t = dataStore.get().tasks.find((x) => x.id === taskId);
  const was = occurrenceChange(taskId, day);
  if (!t) return was;
  const next: OccurrenceChange = { ...was, ...p };
  if (next.who === t.who) delete next.who;
  if (next.slot === t.slot) delete next.slot;
  if (next.time === t.time) delete next.time;
  if (next.remind === t.remind) delete next.remind;
  if (next.notify && next.notify.length === t.notify.length && next.notify.every((n) => t.notify.includes(n)))
    delete next.notify;
  if (!next.skip) delete next.skip;
  if (!next.moveTo || next.moveTo === day) delete next.moveTo;
  setTaskChange(taskId, day, next);
  return was;
}
/**
 * Move overdue items to today ("Move all to today" on the Overdue section): a one-off is due today;
 * a repeating task's missed time shows today instead (that occurrence moved, as "just this one"); one
 * that repeats from when it's done counts as due today rather than overdue. Returns an Undo.
 */
export function moveToToday(items: DueItem[], today: string): () => void {
  const undo: (() => void)[] = [];
  const d = dataStore.get();
  for (const x of items) {
    const t = d.tasks.find((y) => y.id === x.task.id);
    if (!t) continue;
    const r = t.repeat;
    if (!r) {
      const was = t.due;
      editTask(t.id, { due: today });
      undo.push(() => editTask(t.id, { due: was }));
      continue;
    }
    // The day the missed time was for: its due day (one that repeats from when it's done is keyed by
    // the day it fell due)
    const day =
      r.kind === 'afterDone'
        ? dueAfter(
            r,
            d.taskDone
              .filter((y) => y.task === t.id)
              .reduce<string | undefined>((a, y) => (!a || y.day > a ? y.day : a), undefined),
          )
        : x.day;
    const was = changeOccurrence(t.id, day, { moveTo: today });
    undo.push(() => setTaskChange(t.id, day, was));
  }
  return () => {
    for (const u of undo) u();
  };
}

/** Check a task off for a due day (`by`: who did it, if known), or un-check it */
export function setTaskDone(taskId: string, day: string, done: boolean, by: string | null = null): void {
  if (done) haptic('confirm');
  writeTaskDone(taskId, day, done, by);
  // A one-off reminder from a list item ticks (or unticks) that item too
  const t = dataStore.get().tasks.find((x) => x.id === taskId);
  if (t && !t.repeat && t.listId && t.listItemId) writeItemDone(t.listId, t.listItemId, done);
}
function writeTaskDone(taskId: string, day: string, done: boolean, by: string | null = null): void {
  const others = (d: Data) => d.taskDone.filter((x) => !(x.task === taskId && x.day === day));
  if (done) {
    const row: TaskDone = { task: taskId, day, at: new Date().toISOString(), by };
    set((d) => ({ ...d, taskDone: [...others(d), row] }));
    saveTask(() => api.markDone(taskId, day, { at: row.at, by }));
  } else {
    // Its steps for that day go too (the Worker clears them as well)
    set((d) => ({
      ...d,
      taskDone: others(d),
      stepDone: d.stepDone.filter((x) => !(x.task === taskId && x.day === day)),
    }));
    saveTask(() => api.unmarkDone(taskId, day));
  }
}

/**
 * Check a step off for a task's due day, or un-check it. Checking off the last one completes the task;
 * un-checking one of a done task un-completes it and keeps the others checked.
 */
export function setStepDone(t: Task, stepId: string, day: string, done: boolean, by: string | null = null): void {
  const d = dataStore.get();
  const steps = t.steps ?? [];
  const taskDone = d.taskDone.some((x) => x.task === t.id && x.day === day);
  const had = stepsDone(t, day, taskDone, d.stepDone);
  if (done === had.has(stepId)) return;
  const write = (id: string, on: boolean) => {
    set((x) => ({
      ...x,
      stepDone: on
        ? [...x.stepDone, { task: t.id, step: id, day }]
        : x.stepDone.filter((s) => !(s.task === t.id && s.step === id && s.day === day)),
    }));
    saveTask(() => (on ? api.markStep(t.id, id, day) : api.unmarkStep(t.id, id, day)));
  };
  if (!done) {
    if (taskDone) {
      // Not done after all: the task comes undone, and its other steps stay checked
      setTaskDone(t.id, day, false, by);
      for (const s of steps) if (s.id !== stepId) write(s.id, true);
    } else write(stepId, false);
    return;
  }
  const last = steps.every((s) => s.id === stepId || had.has(s.id));
  if (!last) haptic('tick');
  write(stepId, true);
  if (last) setTaskDone(t.id, day, true, by);
}

// Rooms chores belong to (the House screen). Saved with the tasks (src/data/taskSync.ts). They show
// most worn first, so there's no dragging them into order.
/** New rooms, last on the House screen (the starter rooms are added this way, all at once) */
export function addRooms(rooms: Omit<Room, 'id'>[]): Room[] {
  const made = rooms.map((r) => ({ ...r, id: newId() }));
  set((d) => ({ ...d, rooms: [...d.rooms, ...made] }));
  for (const r of made) saveTask(() => api.addRoom(r));
  return made;
}
export function editRoom(id: string, p: Partial<Omit<Room, 'id'>>): void {
  set((d) => ({ ...d, rooms: patch<Room>(d.rooms, id, p) }));
  saveTask(() => api.editRoom(id, p));
}
/** Delete a room; its chores stay, as plain tasks. Returns what Undo needs. */
export function deleteRoom(id: string): { room: Room; at: number; chores: string[] } | null {
  const d = dataStore.get();
  const at = d.rooms.findIndex((r) => r.id === id);
  if (at < 0) return null;
  const chores = d.tasks.filter((t) => t.room === id).map((t) => t.id);
  set({
    ...d,
    rooms: d.rooms.filter((r) => r.id !== id),
    tasks: d.tasks.map((t) => (t.room === id ? { ...t, room: null } : t)),
  });
  saveTask(() => api.deleteRoom(id));
  return { room: d.rooms[at], at, chores };
}
/** Undo a delete: the room comes back where it was, with its chores */
export function restoreRoom(room: Room, at: number, chores: string[]): void {
  set((d) => ({ ...d, rooms: insertAt(d.rooms, room, at) }));
  const order = dataStore.get().rooms.map((r) => r.id);
  saveTask(() => api.addRoom(room));
  saveTask(() => api.orderRooms(order));
  for (const id of chores) editTask(id, { room: room.id });
}

// Each change updates the local copy at once, then is saved to the Worker in the background
// (src/data/listSync.ts), one at a time and in order.
const patchList = (id: string, f: (l: Checklist) => Checklist) =>
  set((d) => ({ ...d, lists: d.lists.map((l) => (l.id === id ? f(l) : l)) }));
const findList = (id: string) => dataStore.get().lists.find((l) => l.id === id);
const findItem = (listId: string, itemId: string) => findList(listId)?.items.find((item) => item.id === itemId);
const listIds = () => dataStore.get().lists.map((l) => l.id);

/** A new, empty list (from the Lists screen it opens with its title ready to type; an event's starts with the event's name) */
export function addList(title = '', emoji = '📝'): Checklist {
  const list: Checklist = { id: newId(), title, emoji, items: [] };
  set((d) => ({ ...d, lists: [...d.lists, list] }));
  saveList(() => api.addList({ id: list.id, title: list.title, emoji: list.emoji }));
  return list;
}
/** Rename a list as it's typed; saved after a pause in typing */
export function renameList(id: string, title: string): void {
  patchList(id, (l) => ({ ...l, title }));
  saveTitleSoon(id, title);
}
/** Change a list's emoji */
export function setListEmoji(id: string, emoji: string): void {
  patchList(id, (l) => ({ ...l, emoji }));
  saveList(() => api.editList(id, { emoji }));
}
/** Save a new order for the lists (from dragging their cards; the grocery list always stays first) */
export function reorderLists(ids: string[]): void {
  set((d) => ({ ...d, lists: orderBy(d.lists, ids) }));
  saveList(() => api.orderLists(ids));
}

/** Remove a list; returns it and where it was, so the change can be undone */
export function deleteList(id: string): { list: Checklist; at: number } | null {
  const lists = dataStore.get().lists;
  const at = lists.findIndex((l) => l.id === id);
  if (at < 0) return null;
  set((d) => ({ ...d, lists: d.lists.filter((l) => l.id !== id) }));
  dropTitle(id);
  saveList(() => api.deleteList(id));
  return { list: lists[at], at };
}
/** Undo a delete: the list comes back, with its items, where it was */
export function restoreList(list: Checklist, at: number): void {
  set((d) => ({ ...d, lists: insertAt(d.lists, list, at) }));
  const order = listIds();
  saveList(() => api.addList(list));
  saveList(() => api.orderLists(order));
}

export function addListItem(listId: string, text: string, heading = false): ListItem {
  const item: ListItem = { id: newId(), text: text.trim(), done: false, ...(heading ? { heading } : {}) };
  patchList(listId, (l) => ({ ...l, items: [...l.items, item] }));
  saveList(() => api.addItem(listId, item));
  return item;
}
/** Change an item's (or heading's) text; blank text keeps the old */
export function editListItem(listId: string, itemId: string, text: string): void {
  const value = text.trim();
  if (!value) return;
  const old = findItem(listId, itemId)?.text;
  patchList(listId, (l) => ({ ...l, items: patch(l.items, itemId, { text: value }) }));
  saveList(() => api.editItem(listId, itemId, { text: value }));
  // Reminders still named after the item follow its new text
  for (const t of linkedTasks(listId, itemId)) if (t.title === old) editTask(t.id, { title: value });
}
export function toggleListItem(listId: string, itemId: string): void {
  const item = findItem(listId, itemId);
  if (!item) return;
  const done = !item.done;
  if (done) haptic('confirm');
  writeItemDone(listId, itemId, done);
  // Its one-off reminders are done (or not) too
  const d = dataStore.get();
  for (const t of linkedTasks(listId, itemId).filter((x) => !x.repeat)) {
    const rows = d.taskDone.filter((x) => x.task === t.id);
    if (done && !rows.length) writeTaskDone(t.id, t.due ?? dayOf(clockNow()), true);
    if (!done) for (const r of rows) writeTaskDone(t.id, r.day, false);
  }
}
function writeItemDone(listId: string, itemId: string, done: boolean): void {
  const item = findItem(listId, itemId);
  if (!item || item.done === done) return;
  patchList(listId, (l) => ({ ...l, items: patch(l.items, itemId, { done }) }));
  saveList(() => api.editItem(listId, itemId, { done }));
}
/** Tasks made as reminders for a list's items (or one item) */
export function linkedTasks(listId: string, itemId?: string): Task[] {
  return dataStore.get().tasks.filter((t) => t.listId === listId && (!itemId || t.listItemId === itemId));
}
/** Keep tasks whose list (or item) is going away, as plain tasks */
export function unlinkTasks(tasks: Task[]): void {
  for (const t of tasks) editTask(t.id, { listId: null, listItemId: null });
}
/** Undo unlinkTasks */
export function relinkTasks(tasks: Task[]): void {
  for (const t of tasks) editTask(t.id, { listId: t.listId, listItemId: t.listItemId });
}

/** Remove an item; returns it and where it was, so the change can be undone */
export function removeListItem(listId: string, itemId: string): { item: ListItem; at: number } | null {
  const list = findList(listId);
  const at = list ? list.items.findIndex((i) => i.id === itemId) : -1;
  if (!list || at < 0) return null;
  patchList(listId, (l) => ({ ...l, items: l.items.filter((i) => i.id !== itemId) }));
  saveList(() => api.deleteItem(listId, itemId));
  return { item: list.items[at], at };
}
/** Undo a removal: the item comes back where it was */
export function restoreListItem(listId: string, item: ListItem, at: number): void {
  patchList(listId, (l) => ({ ...l, items: insertAt(l.items, item, at) }));
  const order = findList(listId)?.items.map((i) => i.id) ?? [];
  saveList(() => api.addItem(listId, item));
  saveList(() => api.orderItems(listId, order));
}

/** Save a new item order (from dragging) */
export function reorderListItems(listId: string, ids: string[]): void {
  patchList(listId, (l) => ({ ...l, items: orderBy(l.items, ids) }));
  saveList(() => api.orderItems(listId, ids));
}
