// Today: the glanceable overview. Never scrolls.
import { tappable } from '../ui/tappable';
import { useRef, useState } from 'react';
import type { CalEvent } from '../data/types';
import { useData } from '../data/store';
import { useEvents } from '../data/hooks';
import { countdowns, person, verseOfDay, weatherNow, laneName } from '../data/select';
import { useTaskLanes } from './tasks/settings';
import { dayOf } from '../lib/repeat';
import { dueToday } from '../data/tasks';
import { fmt } from '../lib/fmt';
import { useNow } from '../lib/clock';
import { closeSheet, go, openSheet } from '../app/ui';
import { GROCERY, openList } from './lists/Lists';
import { useLayout } from '../app/layout';
import { openThemeSheet } from '../app/ThemeSheet';
import { EmptyNote } from '../ui/EmptyNote';
import { Icon } from '../ui/Icon';
import { Ring } from '../ui/Ring';
import { CountdownChip } from '../ui/CountdownChip';
import { Avatar, toneStyle } from '../ui/people';
import { useEdgeFade } from '../ui/hooks';
import { openWeatherSheet } from './WeatherSheet';
import { HomeCalendar } from './HomeCalendar';
import { openPersonTasks } from './tasks/PersonTasksSheet';
import { useGroceryActions } from './lists/useGroceryActions';
import css from './Home.module.css';

export function Home({ active }: { active: boolean }) {
  const events = useEvents();
  const now = useNow();
  const phone = useLayout() === 'phone';

  return (
    <div className={css.home}>
      <header className={css.top}>
        {/* Phones have no sidebar, so the theme picker lives here */}
        {phone && (
          <button className={'icon-btn ' + css.theme} aria-label="Choose a colour theme" onClick={openThemeSheet}>
            <Icon name="palette" size={24} />
          </button>
        )}
        <div
          className={css.clock}
          role="button"
          tabIndex={0}
          {...tappable(() => go('calendar'))}
          aria-label="Open the calendar"
        >
          <div className={css.clockDate}>
            <b>{fmt.day(now)},</b> {fmt.month(now)} {now.getDate()}
          </div>
          <div className={css.time + ' num display-num'}>{fmt.time(now, false)}</div>
        </div>
        <div className={css.mid}>
          <Countdowns list={countdowns(events, now)} active={active} />
          <div
            className={css.date}
            role="button"
            tabIndex={0}
            {...tappable(() => go('calendar'))}
            aria-label="Open the calendar"
          >
            <b>
              {fmt.day(now)}
              <span className={css.dateComma}>,</span>
            </b>{' '}
            {fmt.month(now)} {now.getDate()}
          </div>
        </div>
        <Weather events={events} now={now} />
      </header>

      <div className={css.main}>
        <HomeCalendar now={now} />
      </div>

      <div className={css.side}>
        <TasksCard now={now} />
        <GroceriesCard />
        <VerseCard now={now} />
      </div>
    </div>
  );
}

/** Countdown chips fill the space between the clock and the weather; they scroll if they overflow */
function Countdowns({ list, active }: { list: CalEvent[]; active: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEdgeFade(ref, `${list.length}:${active}`);
  return (
    <div className={css.cds + ' edge-fade'} ref={ref}>
      {list.map((e) => (
        <CountdownChip key={e.id} e={e} />
      ))}
    </div>
  );
}

/** Short and sweet: now, high/low and the one-line advice. Tap for the full forecast. */
function Weather({ events, now }: { events: CalEvent[]; now: Date }) {
  const w = weatherNow(useData('people', 'weather'), events, now);
  if (!w) return <div className={css.wx} />;
  return (
    <button className={css.wx} aria-label="Weather details" onClick={openWeatherSheet}>
      <span className={css.wxNow}>
        <span className={css.wxIcon}>
          <Icon name={w.cond} size={56} />
        </span>
        <span className={css.wxTemp + ' num display-num'}>{w.temp}°</span>
        <span className={css.wxMeta}>
          <span>H {w.hi}°</span>
          <span>L {w.lo}°</span>
        </span>
      </span>
      <span className={css.wxSay}>
        <span>
          <b>{w.summary}.</b>
          <br />
          <small>{w.advice}.</small>
        </span>
        <Icon name="right" size={18} />
      </span>
    </button>
  );
}

/** Today's tasks per person (habits not counted); tap to open Tasks */
function TasksCard({ now }: { now: Date }) {
  const data = useData('family', 'people', 'taskChanges', 'taskDone', 'tasks');
  const due = dueToday(data.tasks, data.taskDone, dayOf(now), data.taskChanges).filter((x) => !x.task.habit);
  // In the order of the Tasks screen's columns (dragged there, saved on this device)
  const who = useTaskLanes(data);
  return (
    <div className={css.chores + ' card'}>
      {/* The icon opens Tasks; each ring opens that person's tasks for today */}
      <button className={css.cardIcon + ' ' + css.choresIcon} aria-label="Open Tasks" onClick={() => go('tasks')}>
        <Icon name="tasks" size={22} />
      </button>
      {!due.length && (
        <EmptyNote className={css.choresEmpty}>
          <i>Nothing</i> due today
        </EmptyNote>
      )}
      <div className={css.rings}>
        {who.map((id) => {
          // Only people with something today get a ring
          const list = due.filter((x) => x.task.who === id);
          if (!list.length) return null;
          const done = list.filter((x) => x.done).length;
          const p = person(data, id);
          // The ring shows how much is done; the avatar inside says whose it is
          return (
            <button
              key={id}
              className={css.ring}
              style={toneStyle(p)}
              onClick={() => openPersonTasks(id)}
              aria-label={`${laneName(data, id)}: ${done} of ${list.length} done`}
            >
              <Ring done={done} total={list.length} size={56} />
              <Avatar p={p} size={38} className={css.ringAvatar} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Groceries: an "Add item" bar, then what's on the list (newest first) as rows to check off. The
 * heading opens the full list. Scrolls when it's long.
 */
function GroceriesCard() {
  const data = useData('groceries', 'inventory');
  const open = data.groceries.filter((g) => !g.done);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const groceries = useGroceryActions(1200);

  const add = () => {
    const n = name.trim();
    if (!n) return setAdding(false);
    groceries.add(n, 'all');
    setName('');
  };
  const check = groceries.check;

  return (
    <div className={css.shop + ' card'}>
      <div className={css.shopHead}>
        <button
          className={css.cardIcon}
          aria-label="Open the grocery list"
          onClick={() => {
            openList(GROCERY);
            go('lists');
          }}
        >
          <Icon name="basket" size={22} />
        </button>
        {/* Beside the icon, outside the scrolling list, so it stays put at the top */}
        {adding ? (
          <input
            className={css.addRow + ' ' + css.addInput}
            autoFocus
            placeholder="What do you need?"
            enterKeyHint="done"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') add();
              if (e.key === 'Escape') {
                setName('');
                setAdding(false);
              }
            }}
            onBlur={() => {
              if (name.trim()) add();
              setAdding(false);
            }}
          />
        ) : (
          <button className={css.addRow} onClick={() => setAdding(true)}>
            <Icon name="plus" size={20} /> Add item
          </button>
        )}
      </div>
      <div className={css.shopList}>
        {!open.length && !adding && (
          <EmptyNote className={css.shopEmpty}>
            All stocked up.
            <br />
            <i>Nothing left to buy.</i>
          </EmptyNote>
        )}
        {[...open].reverse().map((g) => {
          const ticked = groceries.isChecking(g.id);
          return (
            <button key={g.id} className={css.item + (ticked ? ' ' + css.isTicked : '')} onClick={() => check(g)}>
              <span>
                {g.name}
                {g.qty > 1 && <small> ×{g.qty}</small>}
              </span>
              <i>{ticked && <Icon name="check" size={16} />}</i>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function VerseCard({ now }: { now: Date }) {
  const v = verseOfDay(useData('people', 'verse', 'verses'), now);
  const n = v.text.length;
  const size = n > 320 ? ' ' + css.isLongest : n > 180 ? ' ' + css.isVeryLong : n > 100 ? ' ' + css.isLong : '';
  // Tap for the whole verse (a long one can be cut short here)
  return (
    <button
      className={css.verse + ' card'}
      onClick={() => openSheet(() => <VerseSheet text={v.text} ref_={v.ref} version={v.version} />, { compact: true })}
    >
      <p className={css.verseText + size}>
        <VerseText text={v.text} />
      </p>
      <div className={css.verseRef}>
        {v.ref} <span>{v.version}</span>
      </div>
    </button>
  );
}

/** “The verse”, with "LORD" in small capitals as in printed Bibles */
function VerseText({ text }: { text: string }) {
  return (
    <>
      “
      {text.split('LORD').map((part, i) => (
        // Pieces of one fixed text, always in the same order
        // biome-ignore lint/suspicious/noArrayIndexKey: see above
        <span key={i}>
          {i > 0 && <span className={css.sc}>Lord</span>}
          {part}
        </span>
      ))}
      ”
    </>
  );
}

function VerseSheet({ text, ref_, version }: { text: string; ref_: string; version?: string }) {
  return (
    <div className="sheet-pad">
      <p className={css.verseFull}>
        <VerseText text={text} />
      </p>
      <div className={css.verseRef}>
        {ref_} <span>{version}</span>
      </div>
      <div className="sheet-actions">
        <button className="btn btn--solid" onClick={closeSheet}>
          Done
        </button>
      </div>
    </div>
  );
}
