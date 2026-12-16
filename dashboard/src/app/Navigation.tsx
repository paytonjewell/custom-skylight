import { useEffect, useRef, useState } from 'react';
import { store, stored } from '../lib/store';
import { Icon } from '../ui/Icon';
import { menuLeaving, useLeaving } from '../ui/leave';
import { useThumb } from '../ui/useThumb';
import { openSearch } from '../views/search/SearchSheet';
import { TimerIndicator } from '../views/timers/Timers';
import { NAV_VIEWS, SCREENS, type ViewName } from './screens';
import { go, goFromHash, toast, ui } from './ui';
import css from './App.module.css';
import { isLauncher, LAUNCHER_PAGES } from './launcher';

/** Phone tab bar: these get their own tab, with search (the lotus) in the middle; the rest sit under
 *  "More" (in their usual order) */
const PHONE_TABS: readonly ViewName[] = ['home', 'calendar', 'tasks'];
const PHONE_MORE: readonly ViewName[] = [...NAV_VIEWS.filter((v) => !PHONE_TABS.includes(v)), 'settings'];

export function Rail({ view, inert }: { view: ViewName; inert?: boolean }) {
  // The highlight slides from screen to screen (useThumb)
  const rail = useRef<HTMLElement>(null);
  const thumb = useThumb(rail, view);
  return (
    <nav className={css.rail} ref={rail} aria-label="Sections" inert={inert}>
      <span className={css.railThumb} ref={thumb} aria-hidden="true" />
      <button className={css.logo} aria-label="Search or add anything" onClick={openSearch}>
        <span className={css.lotus} />
      </button>
      {NAV_VIEWS.map((v) => (
        <button
          key={v}
          className={css.item + (v === view ? ' ' + css.isActive : '')}
          // Switch the instant a finger lands, not on release; keyboard "clicks" (detail 0) still work
          onPointerDown={(e) => {
            if (e.button === 0) go(v);
          }}
          onClick={(e) => {
            if (e.detail === 0) go(v);
          }}
          aria-label={SCREENS[v].label}
          aria-current={v === view ? 'page' : undefined}
          data-on={v === view || undefined}
        >
          <Icon name={SCREENS[v].icon} size={26} filled={v === view} />
        </button>
      ))}
      <div className={css.railEnd}>
        <TimerIndicator rail />
      </div>
      {/* Settings (and Admin, which opens from it) light the cog */}
      <button
        className={css.item + (view === 'settings' || view === 'admin' ? ' ' + css.isActive : '')}
        onClick={() => go('settings')}
        aria-label={SCREENS.settings.label}
        aria-current={view === 'settings' ? 'page' : undefined}
        data-on={view === 'settings' || view === 'admin' || undefined}
      >
        <Icon name="settings" size={24} filled={view === 'settings' || view === 'admin'} />
      </button>
    </nav>
  );
}

/**
 * Phone navigation: Today, Calendar and Tasks have tabs; "More" opens a small menu with the rest.
 * The lotus in the middle opens search.
 * The active tab is marked by a pill behind its icon.
 */
export function TabBar({ view, inert }: { view: ViewName; inert?: boolean }) {
  const [menu, setMenu] = useState(false);
  const inMore = PHONE_MORE.includes(view);
  // The highlight slides to the chosen tab (useThumb): More while its menu is open or one of its
  // screens is showing, else the screen's own tab
  const on = menu || inMore ? 'more' : view;
  const bar = useRef<HTMLElement>(null);
  const thumb = useThumb(bar, on);
  // The menu shrinks back into the More tab when it closes
  const menuHost = useRef<HTMLDivElement>(null);
  useLeaving(menuHost, menuLeaving);

  const tap = (v: ViewName) => {
    setMenu(false);
    if (v !== view) return go(v);
    // Tapping the current tab again scrolls it back to the top
    for (const el of document.querySelectorAll<HTMLElement>(`#view-${v}, #view-${v} [data-scroll-top]`))
      el.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menu]);

  const tab = (v: ViewName) => (
    <button
      key={v}
      className={css.tab + (v === view ? ' ' + css.isActive : '')}
      aria-current={v === view ? 'page' : undefined}
      data-on={on === v || undefined}
      aria-label={SCREENS[v].label}
      onClick={() => tap(v)}
    >
      <span className={css.tabInd}>
        <Icon name={SCREENS[v].icon} size={26} filled={v === view} />
      </span>
    </button>
  );

  return (
    <>
      <div className={css.menuHost} ref={menuHost}>
        {menu && (
          // A backdrop: Escape closes the menu by keyboard (above)
          // biome-ignore lint/a11y/noStaticElementInteractions: see above
          // biome-ignore lint/a11y/useKeyWithClickEvents: see above
          <div className={css.menuLayer} onClick={() => setMenu(false)}>
            <div className={css.menu + ' menu-pop'} role="menu">
              {PHONE_MORE.map((v) => (
                <button
                  key={v}
                  role="menuitem"
                  className={css.menuItem + (v === view ? ' ' + css.isActive : '')}
                  onClick={() => tap(v)}
                >
                  <Icon name={SCREENS[v].icon} size={22} />
                  {SCREENS[v].label}
                  {v === view && <Icon name="check" size={18} className={css.menuCheck} />}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <nav className={css.tabbar} ref={bar} aria-label="Sections" inert={inert}>
        <span className={css.thumb} ref={thumb} aria-hidden="true" />
        {PHONE_TABS.slice(0, 2).map(tab)}
        <button className={css.tab + ' ' + css.tabLogo} aria-label="Search or add anything" onClick={openSearch}>
          <span className={css.lotus} />
        </button>
        {PHONE_TABS.slice(2).map(tab)}
        <button
          className={css.tab + (inMore || menu ? ' ' + css.isActive : '')}
          aria-haspopup="menu"
          aria-expanded={menu}
          data-on={on === 'more' || undefined}
          aria-label="More"
          onClick={() => setMenu(!menu)}
        >
          <span className={css.tabInd}>
            <Icon name="more" size={26} className="i--fill" />
          </span>
        </button>
      </nav>
    </>
  );
}

/** As the phone's home screen (launcher.ts): a small frosted pill with just News, Tasks and Upcoming */
export function LauncherBar({ view, inert }: { view: ViewName; inert?: boolean }) {
  const bar = useRef<HTMLElement>(null);
  const thumb = useThumb(bar, view);
  return (
    <nav className={css.tabbar + ' ' + css.launcherBar} ref={bar} aria-label="Sections" inert={inert}>
      <span className={css.thumb} ref={thumb} aria-hidden="true" />
      {LAUNCHER_PAGES.map((v) => (
        <button
          key={v}
          className={css.tab + (v === view ? ' ' + css.isActive : '')}
          aria-current={v === view ? 'page' : undefined}
          data-on={v === view || undefined}
          aria-label={SCREENS[v].label}
          onClick={() => go(v)}
        >
          <span className={css.tabInd}>
            <Icon name={SCREENS[v].icon} size={26} filled={v === view} />
          </span>
        </button>
      ))}
    </nav>
  );
}

/** Ctrl/Cmd+K opens search, unless a pop-up is open (it would close, losing what's typed in it) */
export function useNavigation(view: ViewName) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'k' || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
      e.preventDefault(); // (some browsers search the web with it)
      const s = ui.get();
      if (s.mode === 'day' && !s.sheet) openSearch();
    };
    window.addEventListener('hashchange', goFromHash);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('hashchange', goFromHash);
      document.removeEventListener('keydown', onKey);
    };
  }, []);
  useDragTips(view);
}

/**
 * Things can be moved by holding them, then dragging. The first time each screen with that is opened
 * on this device, a tip says what can be dragged there (once; saved on the device).
 */
const DRAG_TIPS: Partial<Record<ViewName, string>> = {
  tasks: 'Hold a task to drag it to another time of day or person, or a column’s heading to move the column',
  calendar: 'Hold an event to drag it to another time or day',
  lists: 'Hold a list or an item to drag it into a new order',
  kitchen: 'Hold a recipe or a planned dinner to drag it onto a day',
  news: 'Hold a topic to drag it into a new order',
  photos: 'Hold a photo to drag it into a new order',
};
function useDragTips(view: ViewName) {
  useEffect(() => {
    const tip = DRAG_TIPS[view];
    if (!tip || stored('tip.drag.' + view, '') === '1') return;
    const t = setTimeout(() => {
      // The home screen's Tasks page has nothing to drag
      if (view === 'tasks' && isLauncher()) return;
      store('tip.drag.' + view, '1');
      toast(
        <>
          <b>Tip:</b> {tip}
        </>,
        { icon: 'bolt', ms: 7000 },
      );
    }, 900);
    return () => clearTimeout(t);
  }, [view]);
}
