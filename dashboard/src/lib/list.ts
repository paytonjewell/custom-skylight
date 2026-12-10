// Small immutable helpers for lists of records with ids (the data store's arrays).

/** The list with one record's fields changed */
export const patch = <T extends { id: string }>(list: T[], id: string, p: Partial<T>): T[] =>
  list.map((x) => (x.id === id ? { ...x, ...p } : x));

/** The list with `item` back at index `at` (for Undo); a copy already in the list is replaced */
export function insertAt<T extends { id: string }>(list: T[], item: T, at: number): T[] {
  const out = list.filter((x) => x.id !== item.id);
  out.splice(Math.min(at, out.length), 0, item);
  return out;
}

/**
 * Items as they're shown: done ones last in each section, a section being the items under a heading
 * (or above the first one) on a list, or the whole group of tasks. Only the display changes, not the
 * saved order, so unchecking one puts it back where it was; everything else keeps its order.
 */
export function doneLast<T extends { done?: unknown; heading?: boolean }>(items: readonly T[]): T[] {
  const out: T[] = [];
  let done: T[] = [];
  for (const i of items) {
    if (i.heading) {
      out.push(...done, i);
      done = [];
    } else (i.done ? done : out).push(i);
  }
  return [...out, ...done];
}

/** The records in the order of `ids` (ids with no record are skipped) */
export function orderBy<T extends { id: string }>(list: T[], ids: string[]): T[] {
  const byId = new Map(list.map((x) => [x.id, x]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}
