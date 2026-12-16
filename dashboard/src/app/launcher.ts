// The phone app as the home screen (android/.../LauncherActivity.java): News, Tasks and Upcoming side
// by side, the lock's person's tasks only, a pull down to search apps and a swipe up for the app list.
// The app list is native, so apps open when the dashboard can't be reached.
import { registerPlugin } from '@capacitor/core';
import { createStore, useStore } from '../lib/store';
import { flicked, trackDrag } from '../ui/drag';
import { closeSheet, go, ui } from './ui';

// Never resolve a promise with the plugin itself: it answers to `then` too (see src/data/push.ts)
export interface HomeApp {
  id: string;
  name: string;
  /** A data: URL */
  icon: string;
}

const plugin = registerPlugin<{
  info(): Promise<{ launcher: boolean; person: string; pageBar?: boolean }>;
  openDrawer(o: { search: boolean }): Promise<void>;
  setPage(o: { view: string }): Promise<void>;
  openHomeSettings(): Promise<void>;
  setTheme(o: { theme: string }): Promise<void>;
  apps(o: { refresh: boolean }): Promise<{ apps: HomeApp[] }>;
  openApp(o: { id: string }): Promise<void>;
  appMenu(o: { id: string }): Promise<void>;
}>('Launcher');

export const LAUNCHER_PAGES = ['news', 'tasks', 'upcoming'] as const;

/** bar: whether the page draws the bottom bar (app builds from before that have their own) */
type Launcher = { on: boolean; person: string | null; bar: boolean };
const state = createStore<Launcher>({ on: false, person: null, bar: false });
export const useLauncher = <U>(select: (s: Launcher) => U): U => useStore(state, select);
export const isLauncher = () => state.get().on;

const openApps = (search: boolean) => void plugin.openDrawer({ search });
export const openHomeSettings = () => plugin.openHomeSettings();
export const openApp = (id: string) => void plugin.openApp({ id }).catch(() => loadApps(false));
export const openAppMenu = (id: string) => void plugin.appMenu({ id });

const appStore = createStore<HomeApp[]>([]);
export const useHomeApps = () => useStore(appStore, (a) => a);
/** The home screen's apps (LauncherPlugin.apps). Rejects on an app build from before them. */
export function loadApps(refresh: boolean): void {
  void plugin
    .apps({ refresh })
    .then((r) => appStore.set(r.apps))
    .catch(() => {});
}

export async function startLauncher(): Promise<void> {
  // Rejects on an app build from before the home screen
  const info = await plugin.info().catch(() => null);
  if (!info?.launcher) return;
  state.set({ on: true, person: info.person || null, bar: !!info.pageBar });
  // Without it, no room is left for a bar below the page (css/tokens.css)
  if (!info.pageBar) document.documentElement.classList.add('launcher');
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
  sendTheme();
  // Android calls this when the apps may have changed (LauncherActivity.dockChanged)
  (window as Window & { launcherApps?: () => void }).launcherApps = () => loadApps(true);
  loadApps(false);
  watchUpdates();
  watchSwipes();
}

/** The app list is native: it's told the theme, now and whenever it changes (useApplyTheme) */
function sendTheme(): void {
  const root = document.documentElement;
  const send = () => {
    // Rejects on an app build from before the themed app list
    if (root.dataset.theme) void plugin.setTheme({ theme: root.dataset.theme }).catch(() => {});
  };
  send();
  new MutationObserver(send).observe(root, { attributeFilter: ['data-theme'] });
}

/**
 * The home screen stays open for days and has no pull to refresh: coming back to it, reload if the
 * dashboard has been deployed since (its script's name changes).
 */
function watchUpdates(): void {
  const running = document.querySelector('script[type="module"][src*="/assets/"]')?.getAttribute('src');
  if (!running) return;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || ui.get().sheet) return;
    void fetch('/', { cache: 'no-store' })
      .then(async (r) => {
        const page = await r.text();
        // Not the sign-in page or an error: a dashboard page with a different script
        if (r.ok && /src="\/assets\/index-/.test(page) && !page.includes(running)) location.reload();
      })
      .catch(() => {});
  });
}

/** Whether something under the finger is scrolled down, so a downward drag scrolls it back */
function canScrollBack(from: Element | null): boolean {
  for (let n = from; n; n = n.parentElement) if (n.scrollTop > 0) return true;
  return false;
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
 * itself (a task's row, the calendar's days). Upwards with nothing left to scroll: the app list;
 * downwards from the top: search.
 */
function watchSwipes(): void {
  let track: ReturnType<typeof trackDrag> | null = null;
  let swipesItself = false;
  let scrolls = false;
  let scrolled = false;
  document.addEventListener(
    'touchstart',
    (e) => {
      const el = e.target as Element;
      track = null;
      if (e.touches.length !== 1 || ui.get().sheet) return;
      swipesItself = !!el.closest('[data-swipes], .pager, input, textarea');
      scrolls = canScrollOn(el);
      scrolled = canScrollBack(el);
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
      const i = LAUNCHER_PAGES.indexOf(ui.get().view as (typeof LAUNCHER_PAGES)[number]);
      const next = LAUNCHER_PAGES[i + (dx < 0 ? 1 : -1)];
      if (i >= 0 && next) go(next);
    } else if (axis === 'y' && dy < -90 && !scrolls) openApps(false);
    else if (axis === 'y' && dy > 90 && !scrolled) openApps(true);
  });
}
