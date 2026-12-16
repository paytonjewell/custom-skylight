// The phone app as the home screen (android/.../LauncherActivity.java): News, Tasks and Calendar side
// by side, the lock's person's tasks only, a pull down to search apps and a swipe up for the app list.
// The bar along the bottom and the app list are native, so they work when the dashboard doesn't.
import { registerPlugin } from '@capacitor/core';
import { createStore, useStore } from '../lib/store';
import { flicked, trackDrag } from '../ui/drag';
import { closeSheet, go, ui } from './ui';

// Never resolve a promise with the plugin itself: it answers to `then` too (see src/data/push.ts)
const plugin = registerPlugin<{
  info(): Promise<{ launcher: boolean; person: string }>;
  openDrawer(o: { search: boolean }): Promise<void>;
  setPage(o: { view: string }): Promise<void>;
  openHomeSettings(): Promise<void>;
}>('Launcher');

const PAGES = ['news', 'tasks', 'calendar'] as const;

const state = createStore<{ on: boolean; person: string | null }>({ on: false, person: null });
export const useLauncher = <U>(select: (s: { on: boolean; person: string | null }) => U): U => useStore(state, select);
export const isLauncher = () => state.get().on;

export const openApps = (search: boolean) => void plugin.openDrawer({ search });
export const openHomeSettings = () => plugin.openHomeSettings();

export async function startLauncher(): Promise<void> {
  // Rejects on an app build from before the home screen
  const info = await plugin.info().catch(() => null);
  if (!info?.launcher) return;
  state.set({ on: true, person: info.person || null });
  document.documentElement.classList.add('launcher');
  const w = window as Window & { launcherGo?: (view: string) => void; launcherHome?: () => void };
  w.launcherGo = (view) => {
    closeSheet();
    go(view);
  };
  w.launcherHome = () => w.launcherGo?.('tasks');
  go('tasks');
  let view = ui.get().view;
  void plugin.setPage({ view });
  ui.subscribe(() => {
    if (ui.get().view === view) return;
    view = ui.get().view;
    void plugin.setPage({ view });
  });
  watchSwipes();
}

/** Whether something under the finger can still scroll further up the page */
function canScrollOn(from: Element | null): boolean {
  for (let n = from; n; n = n.parentElement) {
    if (n.scrollHeight - n.clientHeight - n.scrollTop <= 1) continue;
    // The page itself scrolls without saying so in its styles
    if (n === document.scrollingElement) return true;
    const overflow = getComputedStyle(n).overflowY;
    if (overflow === 'auto' || overflow === 'scroll') return true;
  }
  return false;
}

/**
 * Sideways on the page: the next or previous screen, unless the finger is on something that swipes
 * itself (a task's row, the calendar's days). Upwards with nothing left to scroll: the app list.
 */
function watchSwipes(): void {
  let track: ReturnType<typeof trackDrag> | null = null;
  let swipesItself = false;
  let scrolls = false;
  document.addEventListener(
    'touchstart',
    (e) => {
      const el = e.target as Element;
      track = null;
      if (e.touches.length !== 1 || ui.get().sheet) return;
      swipesItself = !!el.closest('[data-swipes], .pager, input, textarea');
      scrolls = canScrollOn(el);
      track = trackDrag(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp);
    },
    { passive: true },
  );
  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length !== 1 || document.querySelector('[data-dragging]')) track = null;
      track?.move(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp);
    },
    { passive: true },
  );
  document.addEventListener('touchend', (e) => {
    if (!track) return;
    const t = e.changedTouches[0];
    const drag = track.move(t.clientX, t.clientY, e.timeStamp);
    track = null;
    const { dx, dy, axis } = drag;
    if (axis === 'x' && !swipesItself && (Math.abs(dx) > 90 || (Math.abs(dx) > 40 && flicked(drag, 40)))) {
      const i = PAGES.indexOf(ui.get().view as (typeof PAGES)[number]);
      const next = PAGES[i + (dx < 0 ? 1 : -1)];
      if (i >= 0 && next) go(next);
    } else if (axis === 'y' && dy < -90 && !scrolls) openApps(false);
  });
}
