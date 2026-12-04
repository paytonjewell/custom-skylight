// Leo mode (the frame only): a photo slideshow over everything, for a toddler to swipe through without
// changing anything. Only the PIN turns it off (LeoMode.tsx). Saved on this device, so a reload or an
// app update comes back still locked.
import { createStore, store, stored, useStore } from '../lib/store';

export const leo = createStore<boolean>(stored('leoMode', '0') === '1');

export function setLeo(on: boolean): void {
  leo.set(on);
  store('leoMode', on ? '1' : '0');
}

export const useLeo = (): boolean => useStore(leo, (s) => s);
