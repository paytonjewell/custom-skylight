import { lazy, Suspense, useRef, useState, type ComponentType } from 'react';
import { EmptyNote } from '../ui/EmptyNote';
import { Icon } from '../ui/Icon';
import { Calendar } from '../views/calendar/Calendar';
import { Upcoming } from '../views/Upcoming';
import { Home } from '../views/Home';
import { Lists } from '../views/lists/Lists';
import { News } from '../views/News';
import { Tasks } from '../views/tasks/Tasks';
import { TimerAlarm, TimerIndicator } from '../views/timers/Timers';
import { Diag, diagEnabled } from './Diag';
import { useLauncher } from './launcher';
import { IS_APP, useLayout } from './layout';
import { LockMode } from './LockMode';
import { Rail, LauncherBar, TabBar, useNavigation } from './Navigation';
import { Ambient, SheetHost, Sleep, Toasts } from './Overlays';
import { VIEWS, type ViewName } from './screens';
import { useApplyTheme } from './theme';
import { useUI } from './ui';
import { UpdateBanner } from './UpdateBanner';
import { useFrameStage } from './useFrameStage';
import { usePullToRefresh } from './usePullToRefresh';
import css from './App.module.css';

type Screen = ComponentType<{ active: boolean }>;

function lazyScreen(load: () => Promise<Screen>) {
  return lazy(() =>
    load().then(
      (Screen) => ({ default: Screen }),
      () => ({ default: ScreenUnavailable }),
    ),
  );
}

function ScreenUnavailable() {
  return (
    <EmptyNote large>
      Couldn’t load this screen.{' '}
      <button type="button" className="btn" onClick={() => location.reload()}>
        Reload dashboard
      </button>
    </EmptyNote>
  );
}

const COMPONENTS: Record<ViewName, Screen> = {
  home: Home,
  calendar: Calendar,
  upcoming: Upcoming,
  tasks: Tasks,
  lists: Lists,
  kitchen: lazyScreen(() => import('../views/recipes/Kitchen').then((m) => m.Kitchen)),
  christmas: lazyScreen(() => import('../views/christmas/Christmas').then((m) => m.Christmas)),
  news: News,
  photos: lazyScreen(() => import('../views/Photos').then((m) => m.Photos)),
  settings: lazyScreen(() => import('../views/settings/Settings').then((m) => m.Settings)),
  admin: lazyScreen(() => import('../views/admin/Admin').then((m) => m.Admin)),
};

const SHOW_DIAG = diagEnabled();

export function App() {
  useApplyTheme();
  const view = useUI((s) => s.view);
  const mode = useUI((s) => s.mode);
  // A full-height sheet pushes the screen back on phones (App.module.css); a short one only dims it
  const sheet = useUI((s) => (s.sheet ? (s.sheet.compact ? 'compact' : 'full') : undefined));
  // While a sheet is open, what's behind it can't be tapped, tabbed to or read out (the sheet is a modal dialog)
  const covered = sheet !== undefined;
  const phone = useLayout() === 'phone';
  const stage = useRef<HTMLDivElement>(null);
  const views = useRef<HTMLElement>(null);
  const indicator = useRef<HTMLDivElement>(null);
  useFrameStage(stage, phone);
  useNavigation(view);
  const launcher = useLauncher((s) => s.on);
  // Not on the home screen: pulling down there is search (launcher.ts)
  usePullToRefresh(phone && !launcher, views, indicator);
  const launcherBar = useLauncher((s) => s.bar);

  return (
    <div className={css.stage} id="stage" data-mode={mode} data-sheet={sheet} ref={stage}>
      {!phone && <Rail view={view} inert={covered} />}
      <main className={css.views} ref={views} inert={covered}>
        {VIEWS.map((name) => (
          <ScreenView key={name} name={name} active={name === view} />
        ))}
      </main>
      {phone && (
        <>
          {/* Today has no navigation bar (src/ui/headers.tsx): a soft fade keeps the status bar clear */}
          {view === 'home' && <div className={css.topEdge} aria-hidden="true" />}
          {/* The home screen's bar has just its three pages */}
          {!launcher ? (
            <TabBar view={view} inert={covered} />
          ) : (
            launcherBar && <LauncherBar view={view} inert={covered} />
          )}
          <TimerIndicator inert={covered} />
          <div className={css.ptr} ref={indicator} aria-hidden="true">
            <Icon name="refresh" size={22} />
          </div>
        </>
      )}
      <Toasts />
      {IS_APP && <UpdateBanner />}
      <SheetHost />
      <TimerAlarm />
      <Ambient active={mode === 'ambient'} />
      {!phone && <LockMode />}
      <Sleep />
      {SHOW_DIAG && <Diag />}
    </div>
  );
}

function ScreenView({ name, active }: { name: ViewName; active: boolean }) {
  const [visited, setVisited] = useState(active);
  if (active && !visited) setVisited(true);
  const Screen = COMPONENTS[name];
  return (
    <section
      className={css.view + (name === 'photos' ? ' ' + css.bleed : '') + (active ? ' ' + css.isActive : '')}
      id={'view-' + name}
      inert={!active}
    >
      {/* Mount on first visit and keep each screen's state and scroll position between visits. */}
      {visited && (
        <Suspense
          fallback={
            <EmptyNote large>
              <span role="status">Loading…</span>
            </EmptyNote>
          }
        >
          <Screen active={active} />
        </Suspense>
      )}
    </section>
  );
}
