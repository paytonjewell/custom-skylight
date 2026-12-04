// Locked modes (the frame only), shown over everything until the PIN turns them off (LockMode.tsx):
// - 'leo': a photo slideshow for a toddler to swipe through without changing anything
// - 'pets': one thank-you picture for the pet sitter, up all day (never the ambient photos)
// Saved on this device, so a reload or an app update comes back still locked.
import { createStore, store, stored, useStore } from '../lib/store';

export type LockKind = 'leo' | 'pets';

function saved(): LockKind | null {
  const v = stored('lockMode', '');
  if (v === 'leo' || v === 'pets') return v;
  // Before pet sitter mode, only Leo mode was saved, under its own key
  return stored('leoMode', '0') === '1' ? 'leo' : null;
}

export const lock = createStore<LockKind | null>(saved());

export function setLock(kind: LockKind | null): void {
  lock.set(kind);
  store('lockMode', kind ?? '');
  store('leoMode', '0');
}

export const useLock = (): LockKind | null => useStore(lock, (s) => s);
