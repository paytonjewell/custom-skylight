import { haptic } from '../app/haptics';
import { insertAt, patch } from '../lib/list';
import { api } from './api';
import { STORES } from './grocery';
import { saveGrocery } from './grocerySync';
import { categorize, findGrocery, spellGrocery } from './select';
import { dataStore, newId } from './store';
import type { Grocery } from './types';

const set = dataStore.set;

// Each change updates the local copy at once, then is saved to the Worker in the background
// (src/data/grocerySync.ts), one at a time and in order.
const groceryIds = () => dataStore.get().groceries.map((g) => g.id);

/** Remember a name's aisle here too, so adding it again goes to the same aisle before the next refresh */
const rememberAisle = (name: string, cat: string) =>
  set((d) => ({
    ...d,
    groceryNames: [
      [name, cat] as [string, string],
      ...d.groceryNames.filter(([n]) => n.toLowerCase() !== name.toLowerCase()),
    ],
  }));

export function setQty(id: string, qty: number): void {
  const q = Math.max(1, qty);
  set((d) => ({ ...d, groceries: patch(d.groceries, id, { qty: q }) }));
  saveGrocery(() => api.editGrocery(id, { qty: q }));
}
export function setGroceryDone(id: string, done: boolean): void {
  if (done) haptic('confirm');
  set((d) => ({ ...d, groceries: patch(d.groceries, id, { done }) }));
  saveGrocery(() => api.editGrocery(id, { done }));
}
/** Fix an item's name (blank keeps the old); its aisle is remembered under the new name */
export function renameGrocery(id: string, raw: string): void {
  const name = raw.trim();
  const g = dataStore.get().groceries.find((x) => x.id === id);
  if (!name || !g || name === g.name) return;
  set((d) => ({ ...d, groceries: patch(d.groceries, id, { name }) }));
  rememberAisle(name, g.cat);
  saveGrocery(() => api.editGrocery(id, { name }));
}
/** Move an item to another store's list */
export function setGroceryStore(id: string, store: string): void {
  set((d) => ({ ...d, groceries: patch(d.groceries, id, { store }) }));
  saveGrocery(() => api.editGrocery(id, { store }));
}

/**
 * Add an item by name: bumps the quantity if it's already on the list, moves it back from Purchased
 * if it was checked off, otherwise adds it to the aisle it was in before (or a best guess for a new
 * name). New items go to the store whose list is showing, else the first store (PickNSave).
 */
export function addGrocery(raw: string, storeFilter: string): { item: Grocery; kind: 'more' | 'revived' | 'new' } {
  const d = dataStore.get();
  const name = raw.trim();
  const open = findGrocery(d, name, false);
  if (open) {
    const item = { ...open, qty: open.qty + 1 };
    // Already on the list: any copies under Purchased go (they'd only be duplicates)
    const stale = d.groceries.filter((g) => g.done && g.name.toLowerCase() === name.toLowerCase()).map((g) => g.id);
    set({ ...d, groceries: patch(d.groceries, open.id, { qty: item.qty }).filter((g) => !stale.includes(g.id)) });
    saveGrocery(() => api.editGrocery(open.id, { qty: item.qty, used: true }));
    if (stale.length) saveGrocery(() => api.clearGroceries(stale));
    return { item, kind: 'more' };
  }
  const got = findGrocery(d, name, true);
  if (got) {
    // Back from Purchased, to the store whose list is showing (or the store it was at)
    const store = storeFilter === 'all' ? got.store : storeFilter;
    const item = { ...got, done: false, qty: 1, store };
    set({ ...d, groceries: patch(d.groceries, got.id, { done: false, qty: 1, store }) });
    saveGrocery(() => api.editGrocery(got.id, { done: false, qty: 1, store, used: true }));
    return { item, kind: 'revived' };
  }
  const item: Grocery = {
    id: newId(),
    name: spellGrocery(d, name),
    cat: categorize(d, name),
    qty: 1,
    store: storeFilter === 'all' ? STORES[0].id : storeFilter,
    done: false,
    note: '',
  };
  set({ ...d, groceries: [...d.groceries, item] });
  rememberAisle(item.name, item.cat);
  saveGrocery(() => api.addGrocery(item));
  return { item, kind: 'new' };
}

/** Remove the given checked-off items; returns them so the change can be undone. */
export function clearGroceries(ids: string[]): Grocery[] {
  const gone = dataStore.get().groceries.filter((g) => ids.includes(g.id));
  set((d) => ({ ...d, groceries: d.groceries.filter((g) => !ids.includes(g.id)) }));
  saveGrocery(() => api.clearGroceries(ids));
  return gone;
}
/** Undo a clear: the items come back (at the end, checked off as they were) */
export function restoreGroceries(items: Grocery[]): void {
  set((d) => ({ ...d, groceries: [...d.groceries, ...items] }));
  for (const g of items) saveGrocery(() => api.addGrocery(g, true));
}

/** Take an item off the list (its count went below 1); returns it and where it was, for Undo */
export function removeGrocery(id: string): { item: Grocery; at: number } | null {
  const list = dataStore.get().groceries;
  const at = list.findIndex((g) => g.id === id);
  if (at < 0) return null;
  set((d) => ({ ...d, groceries: d.groceries.filter((g) => g.id !== id) }));
  saveGrocery(() => api.deleteGrocery(id));
  return { item: list[at], at };
}
/** Undo a removal: the item comes back where it was */
export function restoreGrocery(item: Grocery, at: number): void {
  set((d) => ({ ...d, groceries: insertAt(d.groceries, item, at) }));
  const order = groceryIds();
  saveGrocery(() => api.addGrocery(item, true));
  saveGrocery(() => api.orderGroceries(order));
}

/**
 * Save the order from dragging: `placed` is the shown items in their new order, each with the aisle
 * of the heading it ended up under (which is remembered for that name). They fill the places the shown
 * items had, so items not shown (checked off, or at another store while one is picked) keep theirs.
 */
export function placeGroceries(dragged: { id: string; cat: string }[]): void {
  const before = new Map(dataStore.get().groceries.map((g) => [g.id, g]));
  // A refresh during the drag can remove an item that was on screen when it started
  const placed = dragged.filter((p) => before.has(p.id));
  set((d) => {
    const shown = new Set(placed.map((p) => p.id));
    let k = 0;
    const groceries = d.groceries.map((g) => {
      if (!shown.has(g.id)) return g;
      const p = placed[k++];
      return { ...before.get(p.id)!, cat: p.cat };
    });
    return { ...d, groceries };
  });
  for (const p of placed) {
    const g = before.get(p.id);
    if (!g || g.cat === p.cat) continue;
    rememberAisle(g.name, p.cat);
    saveGrocery(() => api.editGrocery(p.id, { cat: p.cat }));
  }
  const order = groceryIds();
  saveGrocery(() => api.orderGroceries(order));
}
