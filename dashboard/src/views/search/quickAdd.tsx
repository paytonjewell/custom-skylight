// The things search can add. Each starts with what's typed, if anything: tasks, events and recipes
// open their form, a list opens ready to fill in, and groceries and kitchen items, which are only a
// name, are added there and then (with Undo), or asked for in AddItemsSheet.
import { addList, renameList } from '../../data/taskListActions';
import { haveNote } from '../../data/kitchen';
import { addInventory, addToGroceries, editInventory, removeInventory } from '../../data/kitchenActions';
import { dataStore } from '../../data/store';
import { go, toast } from '../../app/ui';
import type { IconName } from '../../ui/icons';
import { openAddEventSheet } from '../calendar/AddEventSheet';
import { openList } from '../lists/Lists';
import { openAddRecipe } from '../recipes/openSheets';
import { openTaskSheet } from '../tasks/TaskSheet';
import { openTimers } from '../timers/Timers';
import { openAddItems } from './AddItemsSheet';

interface QuickAdd {
  label: string;
  icon: IconName;
  /** `text`: what's typed, trimmed ('' for nothing) */
  run: (text: string) => void;
}

/** Put something on the grocery list, with Undo; says so if there's some in the kitchen already */
export function addGroceryByName(name: string): void {
  const have = haveNote(dataStore.get().inventory, name);
  const undo = addToGroceries([name]);
  toast(
    <>
      Added <b>{name}</b> to Groceries{have && <> · you have {have}</>}
    </>,
    { icon: 'cart', undo },
  );
}

/** Put something in the kitchen, with Undo. `place`: else where it was kept before, or a guess. */
export function addInventoryByName(name: string, place?: string): void {
  const { item, added } = addInventory(name, place);
  toast(
    added ? (
      <>
        Added <b>{item.name}</b> to the {item.place.toLowerCase()}
      </>
    ) : (
      <>
        <b>{item.name}</b> · now ×{item.qty}
      </>
    ),
    {
      icon: 'check',
      undo: () => {
        if (added) removeInventory(item.id);
        else editInventory(item.id, { qty: item.qty - 1 });
      },
    },
  );
}

export const QUICK_ADDS: QuickAdd[] = [
  { label: 'Task', icon: 'tasks', run: (title) => openTaskSheet(undefined, { title }) },
  { label: 'Event', icon: 'calendar', run: (title) => openAddEventSheet({ title }) },
  {
    label: 'List',
    icon: 'list',
    run: (title) => {
      const { id } = addList();
      if (title) renameList(id, title);
      openList(id);
      go('lists');
    },
  },
  { label: 'Recipe', icon: 'recipe', run: (title) => openAddRecipe({ title }) },
  {
    label: 'Grocery',
    icon: 'cart',
    run: (name) => (name ? addGroceryByName(name) : openAddItems('grocery')),
  },
  {
    label: 'Inventory',
    icon: 'fridge',
    run: (name) => (name ? addInventoryByName(name) : openAddItems('inventory')),
  },
  // What's typed is the timer's name
  { label: 'Timer', icon: 'timer', run: (label) => openTimers(label) },
];

/** What's typed is a link: the only thing to add is the recipe on that page */
export const ADD_FROM_LINK: QuickAdd[] = [
  { label: 'Recipe from this link', icon: 'link', run: (link) => openAddRecipe({ link }) },
];
