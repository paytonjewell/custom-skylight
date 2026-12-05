// Kitchen changes: favorites, the dinner plan, "made", what's on hand. Each changes the app's copy at
// once and is saved by the Worker in the background (src/data/kitchenSync.ts), shared by every screen.
// Adding ingredients to groceries goes through the grocery list's own add (src/data/groceryActions.ts), so it
// lands in the right aisle and syncs like any other item.
import type { InventoryItem, Recipe } from './types';
import { dataStore, newId } from './store';
import { api } from './api';
import { saveKitchen } from './kitchenSync';
import { addGrocery, removeGrocery, setGroceryDone, setQty } from './groceryActions';
import { categorize } from './select';
import { guessPlace, type Place } from './kitchen';
import { core, foodKey, setTaught } from './names';

import { insertAt, patch } from '../lib/list';

const set = dataStore.set;

/** A new recipe, last in the list */
export function addRecipe(r: Recipe): void {
  set((d) => ({ ...d, recipes: [...d.recipes, r] }));
  saveKitchen(() => api.addRecipe(r));
}

/** An edit from the recipe form. Its favorite, "made" and picture stay as they are. */
export function updateRecipe(r: Recipe): void {
  set((d) => ({
    ...d,
    recipes: d.recipes.map((x) =>
      x.id === r.id
        ? {
            ...r,
            favorite: x.favorite,
            ...(x.made ? { made: x.made } : {}),
            ...(x.image ? { image: x.image } : {}),
          }
        : x,
    ),
  }));
  saveKitchen(() => api.saveRecipe(r));
}

/**
 * A recipe's picture from the form: a resized image to upload, or null to go back to the emoji. It's
 * saved after any earlier kitchen changes, so a recipe that's new is on the server first, and the
 * picture shows once it's uploaded.
 */
export function setRecipeImage(id: string, image: Blob | null): void {
  if (!image) {
    set((d) => ({
      ...d,
      recipes: d.recipes.map((x) => {
        if (x.id !== id) return x;
        const { image: _gone, ...rest } = x;
        return rest;
      }),
    }));
    saveKitchen(() => api.clearRecipeImage(id));
    return;
  }
  saveKitchen(async () => {
    const { image: version } = await api.setRecipeImage(id, image);
    set((d) => ({ ...d, recipes: patch(d.recipes, id, { image: version }) }));
  });
}

/**
 * Remove a recipe, and take it off the days it was planned for. Returns how to undo that: it comes
 * back where it was in the list, favorite and all, on the planned days nothing else has taken since.
 */
export function deleteRecipe(id: string): (() => void) | null {
  const { recipes, mealPlan } = dataStore.get();
  const at = recipes.findIndex((r) => r.id === id);
  if (at < 0) return null;
  const recipe = recipes[at];
  const plan = Object.keys(mealPlan).filter((day) => mealPlan[day] === id);
  set((d) => ({
    ...d,
    recipes: d.recipes.filter((r) => r.id !== id),
    mealPlan: Object.fromEntries(Object.entries(d.mealPlan).filter(([, r]) => r !== id)),
  }));
  saveKitchen(() => api.deleteRecipe(id));
  return () => {
    set((d) => {
      const back = { ...d.mealPlan };
      for (const day of plan) back[day] ??= id;
      return { ...d, recipes: insertAt(d.recipes, recipe, at), mealPlan: back };
    });
    saveKitchen(() => api.restoreRecipe(recipe, at, plan));
  };
}

export function toggleFavorite(id: string): void {
  const r = dataStore.get().recipes.find((x) => x.id === id);
  if (!r) return;
  const favorite = !r.favorite;
  set((d) => ({ ...d, recipes: patch(d.recipes, id, { favorite }) }));
  saveKitchen(() => api.editRecipe(id, { favorite }));
}

/** Plan a dinner for a day ('YYYY-MM-DD'), or clear it (null) */
export function planDinner(day: string, id: string | null): void {
  set((d) => {
    const mealPlan = { ...d.mealPlan };
    if (id) mealPlan[day] = id;
    else delete mealPlan[day];
    return { ...d, mealPlan };
  });
  saveKitchen(() => (id ? api.setPlan(day, id) : api.clearPlan(day)));
}

export function markMade(id: string, day: string): void {
  set((d) => ({ ...d, recipes: patch(d.recipes, id, { made: day }) }));
  saveKitchen(() => api.editRecipe(id, { made: day }));
}

/**
 * Add ingredients to the grocery list (as the list's own add does: a name already on it goes up by
 * one, one checked off comes back). Returns how to undo it all.
 */
export function addToGroceries(names: string[]): () => void {
  const undo: (() => void)[] = [];
  for (const name of names) {
    const before = dataStore.get().groceries.find((g) => g.name.toLowerCase() === name.toLowerCase() && !g.done);
    const { item, kind } = addGrocery(name, 'all');
    if (kind === 'new')
      undo.push(() => {
        removeGrocery(item.id);
      });
    else if (kind === 'more' && before) undo.push(() => setQty(item.id, before.qty));
    else if (kind === 'revived') undo.push(() => setGroceryDone(item.id, true));
  }
  return () => {
    for (const f of undo.reverse()) f();
  };
}

// ------------------------------------------------------------ what's on hand
/** Where a new name goes: where it was kept before, else a guess */
export function placeFor(name: string): Place {
  const d = dataStore.get();
  return guessPlace(name, d.inventoryNames, categorize(d, name));
}

const learn = (name: string, place: string) =>
  set((d) => ({
    ...d,
    inventoryNames: [
      [name.toLowerCase(), place] as [string, string],
      ...d.inventoryNames.filter(([n]) => n !== name.toLowerCase()),
    ],
  }));

/**
 * Put something in the kitchen. If it's already there (by name), it goes up by one instead.
 * Returns the item and whether it was new.
 */
export function addInventory(raw: string, place?: string): { item: InventoryItem; added: boolean } {
  const name = raw.trim();
  const d = dataStore.get();
  const had = d.inventory.find((i) => i.name.toLowerCase() === name.toLowerCase());
  if (had) {
    const qty = had.qty + 1;
    set((x) => ({ ...x, inventory: patch(x.inventory, had.id, { qty }) }));
    saveKitchen(() => api.editInventory(had.id, { qty }));
    return { item: { ...had, qty }, added: false };
  }
  const item: InventoryItem = { id: newId(), name, place: place ?? placeFor(name), qty: 1, note: '' };
  set((x) => ({ ...x, inventory: [...x.inventory, item] }));
  learn(name, item.place);
  saveKitchen(() => api.addInventory(item));
  return { item, added: true };
}

export function editInventory(id: string, p: Partial<Omit<InventoryItem, 'id'>>): void {
  const before = dataStore.get().inventory.find((i) => i.id === id);
  if (!before) return;
  set((d) => ({ ...d, inventory: patch<InventoryItem>(d.inventory, id, p) }));
  if (p.place || p.name) learn(p.name ?? before.name, p.place ?? before.place);
  saveKitchen(() => api.editInventory(id, p));
}

/** Take something out; returns it so it can be put back */
export function removeInventory(id: string): InventoryItem | null {
  const item = dataStore.get().inventory.find((i) => i.id === id);
  if (!item) return null;
  set((d) => ({ ...d, inventory: d.inventory.filter((i) => i.id !== id) }));
  saveKitchen(() => api.deleteInventory(id));
  return item;
}
export function restoreInventory(item: InventoryItem): void {
  set((d) => ({ ...d, inventory: [...d.inventory, item] }));
  saveKitchen(() => api.addInventory(item));
}

// ------------------------------------------------------------ taught matches ("I have this")
const setAliases = (pairs: [string, string][]) => {
  setTaught(pairs);
  set((d) => ({ ...d, foodAliases: pairs }));
};

/** From now on, `name` (a recipe's) counts as the on-hand `item`'s food, for everyone. Returns Undo. */
export function teachMatch(name: string, item: InventoryItem): () => void {
  const from = core(name),
    to = foodKey(item.name);
  const before = dataStore.get().foodAliases;
  const had = before.find(([n]) => n === from);
  setAliases([...before.filter(([n]) => n !== from), [from, to]]);
  saveKitchen(() => api.teach(from, to));
  return () => {
    setAliases(
      dataStore
        .get()
        .foodAliases.filter(([n]) => n !== from)
        .concat(had ? [had] : []),
    );
    saveKitchen(() => (had ? api.teach(had[0], had[1]) : api.unteach(from)));
  };
}

/** Forget a taught match (by the core of the name it was taught for) */
export function unteachMatch(from: string): void {
  setAliases(dataStore.get().foodAliases.filter(([n]) => n !== from));
  saveKitchen(() => api.unteach(from));
}
