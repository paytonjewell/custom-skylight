// Which Kitchen tab is open, remembered on each device. Other screens can open one (openKitchen).
import { go } from '../../app/ui';
import { createStore, store, stored } from '../../lib/store';

export const KITCHEN_TABS = [
  ['recipes', 'Recipes'],
  ['inventory', 'Inventory'],
  ['shopping', 'Shopping'],
] as const;
type Tab = (typeof KITCHEN_TABS)[number][0];
const KEY = 'kitchen.tab';

export const kitchenTab = createStore<Tab>(KITCHEN_TABS.find(([t]) => t === stored(KEY, ''))?.[0] ?? 'recipes');

export function pickKitchenTab(tab: Tab): void {
  kitchenTab.set(tab);
  store(KEY, tab);
}
/** Open the Kitchen on one of its tabs */
export function openKitchen(tab: Tab): void {
  pickKitchenTab(tab);
  go('kitchen');
}
