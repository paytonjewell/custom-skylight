// Search everything, and add anything: opened from the lotus (top of the rail, middle of the phone tab
// bar), or with Ctrl/Cmd+K. What's typed is searched for in events, tasks, lists and what's on them,
// groceries, recipes, the kitchen and the news (src/data/search.ts), plus the screens themselves. A
// result opens its own sheet, or its list at that item. Nothing typed, it's just the field, in the
// middle of the screen; once typing pauses, the add buttons (with what's typed) and the results show
// in a panel below it that grows smoothly to fit them.
// With a keyboard: arrows move through the results, Enter opens one (from the field, the first).
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  closeScore,
  matchScore,
  search,
  searchIndex,
  searchText,
  type Found,
  type SearchData,
} from '../../data/search';
import { evLabel, laneName, taskLanes } from '../../data/select';
import { dataStore, useData } from '../../data/store';
import type { Data, Recipe } from '../../data/types';
import { useNow } from '../../lib/clock';
import { dayName, fmtDateShort } from '../../lib/days';
import { fmt } from '../../lib/fmt';
import { dayDiff, dayOf } from '../../lib/repeat';
import { NAV_VIEWS, SCREENS } from '../../app/screens';
import { openTimers } from '../timers/Timers';
import { isPhone } from '../../app/layout';
import { setLock } from '../../app/lock';
import { closeSheet, go, openSheet } from '../../app/ui';
import { EmptyNote } from '../../ui/EmptyNote';
import { Icon } from '../../ui/Icon';
import type { IconName } from '../../ui/icons';
import { eventStyle } from '../../ui/people';
import { openCalendarSettings } from '../calendar/CalendarSettings';
import { openEventSheet } from '../calendar/EventSheet';
import { GROCERY, openList } from '../lists/Lists';
import { openStory } from '../News';
import { PLACE_EMOJI, openInventoryItem } from '../recipes/Inventory';
import { openKitchen } from '../recipes/kitchenTab';
import { RecipeArt } from '../recipes/RecipeArt';
import { openRecipe } from '../recipes/openSheets';
import { whenText } from '../tasks/AllTasks';
import { openPersonTasks } from '../tasks/PersonTasksSheet';
import { openTaskSheet } from '../tasks/TaskSheet';
import { openWeatherSheet } from '../WeatherSheet';
import { ADD_FROM_LINK, QUICK_ADDS } from './quickAdd';
import css from './SearchSheet.module.css';

/** Results shown of each kind until "Show all" */
const SHOWN = 5;
/** How long typing pauses before the results show */
const SETTLE_MS = 180;

/**
 * The panel under the field takes the height of what's in it, so its CSS transition can animate it
 * growing and shrinking (CSS can't animate a height that changes because the content did, even with
 * interpolate-size). Its max-height caps it,
 * and it scrolls past that. Phones leave it alone: the whole sheet scrolls there.
 */
function useGrowToFit(outer: RefObject<HTMLDivElement | null>, inner: RefObject<HTMLDivElement | null>): void {
  useLayoutEffect(() => growToFit(outer.current, inner.current), [outer, inner]);
}

/** (A plain function: the React Compiler won't compile a hook that writes to an element's style) */
function growToFit(box: HTMLElement | null, content: HTMLElement | null) {
  if (!box || !content || isPhone()) return;
  const resize = () => {
    box.style.height = content.offsetHeight + 'px';
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(content);
  return () => ro.disconnect();
}

export function openSearch(): void {
  openSheet(() => <Search />, { cls: css.sheet });
}

/** Somewhere to go: a screen, or a sheet that isn't about one thing */
interface Place {
  label: string;
  icon: IconName;
  /** Other words it's found by */
  words?: string;
  run: () => void;
}
type Result = Found | { kind: 'place'; item: Place };

const LABELS: Record<Result['kind'], string> = {
  place: 'Go to',
  event: 'Events',
  task: 'Tasks',
  list: 'Lists',
  listItem: 'On your lists',
  grocery: 'Groceries',
  recipe: 'Recipes',
  inventory: 'In the kitchen',
  story: 'News',
};

/** "Sam’s", "Pets’" */
const possessive = (name: string) => name + (name.endsWith('s') ? '’' : '’s');

function placesFor(data: Pick<Data, 'family' | 'people' | 'weather'>): Place[] {
  return [
    ...NAV_VIEWS.map((v) => ({
      ...SCREENS[v],
      run: () => {
        // The lists themselves, not whichever one was left open
        if (v === 'lists') openList(null);
        go(v);
      },
    })),
    {
      label: 'Groceries',
      icon: 'cart',
      words: 'shopping list store',
      run: () => {
        openList(GROCERY);
        go('lists');
      },
    },
    { label: 'Recipes', icon: 'recipe', words: 'kitchen dinner meal plan', run: () => openKitchen('recipes') },
    { label: 'Inventory', icon: 'fridge', words: 'kitchen pantry freezer', run: () => openKitchen('inventory') },
    ...taskLanes(data.people).map(
      (who): Place => ({
        label: `${possessive(laneName(data, who))} tasks`,
        icon: 'person',
        run: () => openPersonTasks(who),
      }),
    ),
    ...(data.weather
      ? [{ label: 'Weather', icon: 'partly', words: 'forecast temperature rain', run: openWeatherSheet } as const]
      : []),
    { label: 'Calendar settings', icon: 'settings', words: 'google account', run: openCalendarSettings },
    {
      ...SCREENS.admin,
      words: 'settings devices forget sign out profiles family names colours colors',
      run: () => go('admin'),
    },
    {
      ...SCREENS.settings,
      words: 'theme colour color dark pastel sleep night photo frame ambient lock',
      run: () => go('settings'),
    },
    { label: 'Timers', icon: 'timer', words: 'timer countdown alarm clock minutes kitchen', run: () => openTimers() },
    // The frame only, locked until the PIN (app/LockMode.tsx): photos to swipe through, or the pet
    // sitter's thank-you picture
    ...(isPhone()
      ? []
      : [
          {
            label: 'Leo mode',
            icon: 'baby',
            words: 'kids child toddler lock photos',
            run: () => setLock('leo'),
          } as const,
          {
            label: 'Pet sitter mode',
            icon: 'paw',
            words: 'pets cats chickens sitter thank you lock',
            run: () => setLock('pets'),
          } as const,
        ]),
  ];
}

/** Open a result: its own sheet, or its list at that item */
function openResult(r: Result): void {
  closeSheet();
  switch (r.kind) {
    case 'place':
      r.item.run();
      break;
    case 'event':
      openEventSheet(r.item);
      break;
    case 'task':
      openTaskSheet(r.item);
      break;
    case 'recipe':
      openRecipe(r.item.id);
      break;
    case 'inventory':
      openInventoryItem(r.item.id);
      break;
    case 'story':
      openStory(r.item, dataStore.get().newsTopics.find(([id]) => id === r.item.topic)?.[1] ?? r.item.topic);
      break;
    case 'list':
      openList(r.item.id);
      go('lists');
      break;
    case 'listItem':
      openList(r.list.id, r.item.id);
      go('lists');
      break;
    case 'grocery':
      openList(GROCERY, r.item.id);
      go('lists');
      break;
  }
}

function Search() {
  const data = useData(
    'ALL',
    'events',
    'family',
    'groceries',
    'inventory',
    'lists',
    'news',
    'people',
    'recipes',
    'stores',
    'taskChanges',
    'taskDone',
    'tasks',
    'weather',
  );
  const now = useNow();
  const [text, setText] = useState('');
  /** Kinds showing all their results, for the text they were asked for */
  const [all, setAll] = useState<{ text: string; kinds: string[] }>({ text: '', kinds: [] });
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const grow = useRef<HTMLDivElement>(null);
  const growInner = useRef<HTMLDivElement>(null);
  useGrowToFit(grow, growInner);

  const index = searchIndex(data, now);
  const places = placesFor(data);
  const typed = text.trim();
  // The field keeps up with typing; the results (and the add buttons) follow once it pauses, so the
  // panel grows once rather than jumping with every letter. Cleared, they go at once.
  const [shownText, setShownText] = useState('');
  useEffect(() => {
    if (!typed) return setShownText('');
    const t = setTimeout(() => setShownText(typed), SETTLE_MS);
    return () => clearTimeout(t);
  }, [typed]);
  const { groups, close } = resultsFor(shownText, index, places);

  const adds = /^https?:\/\/\S+$/i.test(typed) ? ADD_FROM_LINK : QUICK_ADDS;

  /** Arrow keys move through the results; up from the first goes back to the field */
  const onArrows = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const rows = [...(root.current?.querySelectorAll<HTMLElement>('[data-result]') ?? [])];
    const next = rows.indexOf(document.activeElement as HTMLElement) + step;
    if (next < 0) input.current?.focus();
    else rows[Math.min(next, rows.length - 1)]?.focus();
  };

  return (
    <div className={css.search} ref={root}>
      <header className={css.head}>
        <label className={css.field}>
          <Icon name="search" size={24} />
          <input
            ref={input}
            placeholder="Search or add anything…"
            aria-label="Search or add anything"
            autoComplete="off"
            autoFocus
            enterKeyHint="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              onArrows(e);
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
              // On a touch screen it puts the keyboard away, to see the results
              if (!matchMedia('(pointer: fine)').matches) return e.currentTarget.blur();
              const first = resultsFor(typed, index, places).groups[0]?.found[0];
              if (first) openResult(first);
            }}
          />
          {/* The one X: clears what's typed, then (empty) closes the search. On phones the sheet's
              own Close has a row above, so this only clears there. */}
          <button
            className={css.clear + (text ? '' : ' ' + css.isClose)}
            aria-label={text ? 'Clear' : 'Close'}
            // (pressing doesn't take focus from the field, so the keyboard stays up)
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => (text ? setText('') : closeSheet())}
          >
            <Icon name="x" size={24} />
          </button>
        </label>
      </header>

      {/* The add buttons and the results, in a panel that grows (or shrinks) to fit them. Scrolling it
          puts the on-screen keyboard away, to see more of them. */}
      <div className={css.grow} ref={grow} onTouchMove={() => input.current?.blur()}>
        <div ref={growInner}>
          {shownText && (
            <>
              <div className={css.addBox}>
                <div className={css.addHead + ' label'}>
                  Add <span className={css.addText}>“{typed}”</span> as
                </div>
                <div className={css.adds}>
                  {adds.map((a) => (
                    <button
                      key={a.label}
                      className={css.add + ' surface'}
                      onClick={() => {
                        closeSheet();
                        a.run(typed);
                      }}
                    >
                      <Icon name={a.icon} size={20} />
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className={css.results}>
                {close && groups.length > 0 && (
                  <p className={css.close}>
                    No exact matches. <b>Did you mean…</b>
                  </p>
                )}
                {groups.map(({ kind, found }) => {
                  const shown = all.text === shownText && all.kinds.includes(kind) ? found : found.slice(0, SHOWN);
                  return (
                    <section key={kind}>
                      <div className={css.groupHead + ' label'}>{LABELS[kind]}</div>
                      {shown.map((r) => (
                        <ResultRow
                          key={r.kind === 'place' ? r.item.label : r.item.id}
                          r={r}
                          data={data}
                          now={now}
                          typed={shownText}
                          onKeyDown={onArrows}
                        />
                      ))}
                      {found.length > shown.length && (
                        <button
                          className={css.all}
                          data-result
                          onKeyDown={onArrows}
                          onClick={() =>
                            setAll({ text: shownText, kinds: all.text === shownText ? [...all.kinds, kind] : [kind] })
                          }
                        >
                          Show all {found.length}
                        </button>
                      )}
                    </section>
                  );
                })}
                {!groups.length && (
                  <EmptyNote className={css.empty}>
                    Nothing found. <i>Add it above?</i>
                  </EmptyNote>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

interface Results {
  groups: { kind: Result['kind']; score: number; found: Result[] }[];
  /** Nothing matched as typed: these are what it might have been with a typo */
  close: boolean;
}

/** What's found for `text`, by kind, the best match first: places to go as well as everything in the index */
function resultsFor(text: string, index: ReturnType<typeof searchIndex>, places: Place[]): Results {
  const q = searchText(text);
  const find = (match: typeof matchScore): Results['groups'] => {
    const hits = places
      .flatMap((item) => {
        const score = match(q, searchText(item.label), searchText(item.words ?? ''));
        return score === null ? [] : [{ item, score }];
      })
      .sort((a, b) => a.score - b.score);
    const found = hits.map(({ item }): Result => ({ kind: 'place', item }));
    return [
      ...(hits.length ? [{ kind: 'place' as const, score: hits[0].score, found }] : []),
      ...search(index, text, match),
    ].sort((a, b) => a.score - b.score);
  };
  const groups = find(matchScore);
  return groups.length ? { groups, close: false } : { groups: find(closeScore), close: true };
}

/** "Today", "Friday" (this coming week), "Fri, Dec 18", "Mon, Jan 4, 2027" */
function dayText(day: string, today: string): string {
  const away = dayDiff(today, day);
  if (away >= -1 && away < 7) return dayName(away, day);
  return fmtDateShort(day) + (day.slice(0, 4) === today.slice(0, 4) ? '' : `, ${day.slice(0, 4)}`);
}

/** The ingredients that made a recipe match, when its name and tags don't on their own */
function matchedIngredients(r: Recipe, typed: string): string[] {
  const q = searchText(typed);
  if (matchScore(q, searchText(r.title), searchText(r.tags.join(' '))) !== null) return [];
  const words = q.split(' ');
  const names = r.ingredients.map((i) => i.name);
  return [...new Set(names.filter((n) => words.some((w) => (' ' + searchText(n)).includes(' ' + w))))].slice(0, 3);
}

/** How a result shows: what's in its tile (an emoji, or else an icon), its name and a line about it */
interface Look {
  mark?: ReactNode;
  icon: IconName;
  title: string;
  note?: string;
  done?: boolean;
  style?: CSSProperties;
}

function lookOf(r: Result, data: SearchData & Pick<Data, 'ALL'>, now: Date, typed: string): Look {
  const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ');
  const today = dayOf(now);
  switch (r.kind) {
    case 'place':
      return { icon: r.item.icon, title: r.item.label };
    case 'event': {
      const e = r.item;
      return {
        icon: 'calendar',
        mark: e.emoji,
        title: e.emoji ? e.title : evLabel(e),
        note: join(dayText(dayOf(e.start), today), e.allDay ? 'All day' : fmt.range(e.start, e.end), e.loc),
        style: eventStyle(data, e),
      };
    }
    case 'task':
      return {
        icon: 'tasks',
        mark: r.item.emoji,
        title: r.item.title,
        note: join(laneName(data, r.item.who), whenText(r.next, today)),
        done: r.next.done,
      };
    case 'list': {
      const lines = r.item.items.filter((i) => !i.heading);
      return {
        icon: 'list',
        mark: r.item.emoji,
        title: r.item.title || 'Untitled list',
        note: lines.length ? `${lines.filter((i) => i.done).length} of ${lines.length} done` : 'Empty',
      };
    }
    case 'listItem':
      return {
        icon: 'list',
        mark: r.list.emoji,
        title: r.item.text,
        note: r.list.title || 'Untitled list',
        done: r.item.done,
      };
    case 'grocery':
      return {
        icon: 'cart',
        title: r.item.name + (r.item.qty > 1 ? ` ×${r.item.qty}` : ''),
        note: join(r.item.cat, data.stores.find((s) => s.id === r.item.store)?.name, r.item.note),
      };
    case 'recipe': {
      const has = matchedIngredients(r.item, typed);
      return {
        icon: 'recipe',
        mark: <RecipeArt r={r.item} className={css.art} tile />,
        title: r.item.title,
        note: has.length ? `Has ${has.join(', ')}` : join(...r.item.tags.slice(0, 2), `${r.item.minutes} min`),
      };
    }
    case 'inventory':
      return {
        icon: 'fridge',
        mark: PLACE_EMOJI[r.item.place as keyof typeof PLACE_EMOJI],
        title: r.item.name,
        note: join(`${r.item.qty} in the ${r.item.place.toLowerCase()}`, r.item.note),
      };
    case 'story':
      return { icon: 'news', title: r.item.title, note: r.item.source };
  }
}

function ResultRow({
  r,
  data,
  now,
  typed,
  onKeyDown,
}: {
  r: Result;
  data: SearchData & Pick<Data, 'ALL'>;
  now: Date;
  typed: string;
  onKeyDown: (e: KeyboardEvent) => void;
}) {
  const look = lookOf(r, data, now, typed);
  return (
    <button
      className={css.row + (look.done ? ' ' + css.isDone : '')}
      style={look.style}
      data-result
      onKeyDown={onKeyDown}
      onClick={() => openResult(r)}
    >
      <span className={css.mark + (look.style ? ' ' + css.isTinted : '')}>
        {look.mark || <Icon name={look.icon} size={22} />}
      </span>
      <span className={css.text}>
        <b>{look.title}</b>
        {look.note && <small>{look.note}</small>}
      </span>
      <Icon name="right" size={20} className={css.go} />
    </button>
  );
}
