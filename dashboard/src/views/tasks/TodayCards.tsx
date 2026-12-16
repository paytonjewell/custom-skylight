// The Tasks page of the phone's home screen (app/launcher.ts): what's still to do today for one
// person, as cards to check off (not edit or delete) by part of the day, and the home screen's apps
// at the bottom. Hold a card, then drag it to put it in order within its part of the day; an opened
// card's steps are put in order the same way.
import { useEffect, useRef, useState } from 'react';
import { dataStore, useData } from '../../data/store';
import { editTask, setStepDone, setTaskDone } from '../../data/taskListActions';
import { useTaskStatus } from '../../data/taskSync';
import { SLOTS, dueOn, stepsDone, taskNote, type DueItem } from '../../data/tasks';
import { person } from '../../data/select';
import { fmtDate } from '../../lib/days';
import { dayOf } from '../../lib/repeat';
import { useNow } from '../../lib/clock';
import { toast } from '../../app/ui';
import { loadApps, openApp, openAppMenu, useHomeApps } from '../../app/launcher';
import { Icon } from '../../ui/Icon';
import { PageHeader } from '../../ui/headers';
import { usePendingAction } from '../../ui/hooks';
import { useHoldReorder } from '../../ui/useHoldReorder';
import { toneStyle } from '../../ui/people';
import { MustMark } from './PersonList';
import tasks from './Tasks.module.css';
import css from './TodayCards.module.css';

const CHECK_MS = 350; // let the check show before the card leaves

export function TodayCards({ who }: { who: string }) {
  const data = useData('family', 'lists', 'people', 'taskChanges', 'taskDone', 'tasks');
  const status = useTaskStatus();
  const today = dayOf(useNow());
  const pending = usePendingAction(CHECK_MS);
  // In the order dueOn gives (dragged places first), grouped below by part of the day
  const left = dueOn(data.tasks, data.taskDone, today, today, data.taskChanges).filter(
    (x) => x.task.who === who && !x.done,
  );
  const groups: [string, string, DueItem[]][] = [
    ['overdue', 'Overdue', left.filter((x) => x.overdue)],
    ...SLOTS.map(([slot, label]): [string, string, DueItem[]] => [
      slot,
      label,
      left.filter((x) => !x.overdue && x.task.slot === slot),
    ]),
  ];
  // "All clear" only once the tasks have really loaded
  const unknown = !data.tasks.length && status !== 'ready';

  const check = (x: DueItem) =>
    pending.start(x.task.id + x.day, () => {
      setTaskDone(x.task.id, x.day, true, who === 'any' ? null : who);
      toast(
        <>
          <b>{x.task.title}</b> done
        </>,
        { icon: 'check', undo: () => setTaskDone(x.task.id, x.day, false) },
      );
    });

  return (
    <div className={css.page} style={toneStyle(person(data, who))}>
      <PageHeader title="Today" kicker={fmtDate(today) + (left.length ? ` · ${left.length} left` : '')} />
      <div className={css.list}>
        {groups.map(
          ([id, label, items]) =>
            items.length > 0 && (
              <Group
                key={id}
                label={label}
                items={items}
                today={today}
                // Overdue ones come from different parts of the day: they keep their places there
                reorder={id !== 'overdue'}
                isChecking={(x) => pending.isPending(x.task.id + x.day)}
                onCheck={check}
              />
            ),
        )}
      </div>
      {!left.length &&
        (unknown ? (
          <p className={css.empty}>{status === 'error' ? 'Couldn’t load your tasks' : 'Loading tasks…'}</p>
        ) : (
          <div className={css.clear}>
            <span className={css.clearMark}>
              <Icon name="check" size={32} />
            </span>
            <b className="serif">All clear</b>
            <p>Nothing left to do today.</p>
          </div>
        ))}
      <HomeApps />
    </div>
  );
}

/** While a card or step is held, swipes between pages and to the app list stand aside (launcher.ts) */
function useFlagDragging(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    document.documentElement.toggleAttribute('data-dragging', true);
    return () => {
      document.documentElement.toggleAttribute('data-dragging', false);
    };
  }, [on]);
}

/** Number the tasks 1, 2, 3… in this order (only the ones whose number changes are edited) */
function placeTasks(ids: string[]): void {
  const tasks = dataStore.get().tasks;
  ids.forEach((id, i) => {
    if (tasks.find((t) => t.id === id)?.position !== i + 1) editTask(id, { position: i + 1 });
  });
}

/** A part of the day (or Overdue): its heading and its cards, held and dragged into order */
function Group({
  label,
  items,
  today,
  reorder,
  isChecking,
  onCheck,
}: {
  label: string;
  items: DueItem[];
  today: string;
  reorder: boolean;
  isChecking: (x: DueItem) => boolean;
  onCheck: (x: DueItem) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const byId = new Map(items.map((x) => [x.task.id, x]));
  const { order, ghost, ghostStyle, itemProps } = useHoldReorder({
    ids: items.map((x) => x.task.id),
    onCommit: placeTasks,
    container: box,
    scroller: box,
  });
  useFlagDragging(!!ghost);
  const lifted = ghost && byId.get(ghost.id);
  return (
    <section className={css.group}>
      <div className={tasks.groupLabel}>{label}</div>
      <div className={css.cards} ref={box}>
        {order.map((id) => {
          const x = byId.get(id);
          if (!x) return null;
          return (
            <Card
              key={id}
              x={x}
              today={today}
              checking={isChecking(x)}
              onCheck={onCheck}
              move={reorder ? itemProps(id) : undefined}
              lifted={ghost?.id === id}
            />
          );
        })}
        {/* The card being moved, under the finger */}
        {lifted && (
          <div className={css.ghost} style={ghostStyle}>
            <Card x={lifted} today={today} checking={false} onCheck={() => {}} />
          </div>
        )}
      </div>
    </section>
  );
}

/** What useHoldReorder puts on a card: the card is measured, its button picks it up */
type Move = ReturnType<ReturnType<typeof useHoldReorder>['itemProps']>;

function Card({
  x,
  today,
  checking,
  onCheck,
  move,
  lifted,
}: {
  x: DueItem;
  today: string;
  checking: boolean;
  onCheck: (x: DueItem) => void;
  /** Hold to move it (absent on the copy being dragged, and on overdue ones) */
  move?: Move;
  /** This card is being moved: an empty slot shows where it will go */
  lifted?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const data = useData('lists', 'stepDone');
  const t = x.task;
  const steps = t.steps ?? [];
  const done = stepsDone(t, x.day, false, data.stepDone);
  const note = taskNote(x, today, today, data.lists);
  const { ref, ...hold } = move ?? { ref: undefined };
  return (
    <div ref={ref} className={(checking ? tasks.isDone : '') + (lifted ? ' ' + css.lifted : '')}>
      {/* One with steps opens to them: checking off the last completes it */}
      <button
        className={tasks.task + ' ' + css.card}
        aria-expanded={steps.length ? open : undefined}
        onClick={() => (steps.length ? setOpen(!open) : onCheck(x))}
        {...hold}
      >
        <span className={tasks.mark}>
          {t.emoji || <span className={css.ring} />}
          <span className={tasks.check}>
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
              <path d="M5 12.5l4.5 4.5L19 7" />
            </svg>
          </span>
        </span>
        <span className={tasks.text}>
          <b>
            {t.must && <MustMark />}
            {t.title}
          </b>
          {note && (
            <small className={css.note}>
              {note.icon && <Icon name={note.icon} size={13} />}
              {note.text}
            </small>
          )}
        </span>
        {steps.length > 0 && (
          <span className={tasks.count + ' num'}>
            {done.size}/{steps.length}
          </span>
        )}
      </button>
      {open && <Steps x={x} done={done} />}
    </div>
  );
}

/** An opened card's steps: tap one to check it off, hold and drag it to put the steps in order */
function Steps({ x, done }: { x: DueItem; done: Set<string> }) {
  const t = x.task;
  const steps = t.steps ?? [];
  const box = useRef<HTMLDivElement>(null);
  const byId = new Map(steps.map((s) => [s.id, s]));
  const { order, ghost, ghostStyle, itemProps } = useHoldReorder({
    ids: steps.map((s) => s.id),
    onCommit: (ids) => {
      // The steps as the task has them (a row may show one time's own change)
      const own = dataStore.get().tasks.find((y) => y.id === t.id)?.steps ?? steps;
      const by = new Map(own.map((s) => [s.id, s]));
      editTask(t.id, { steps: [...ids.flatMap((id) => by.get(id) ?? []), ...own.filter((s) => !ids.includes(s.id))] });
    },
    container: box,
    scroller: box,
  });
  useFlagDragging(!!ghost);
  const step = (id: string, props?: Move, isLifted?: boolean) => {
    const s = byId.get(id);
    if (!s) return null;
    const on = done.has(s.id);
    return (
      <button
        key={s.id}
        className={tasks.step + (on ? ' ' + tasks.stepDone : '') + (isLifted ? ' ' + css.lifted : '')}
        aria-pressed={on}
        onClick={() => setStepDone(t, s.id, x.day, !on, t.who === 'any' ? null : t.who)}
        {...props}
      >
        <span className={tasks.stepCheck}>{on && <Icon name="check" size={16} />}</span>
        <span className={tasks.stepTitle}>{s.title}</span>
      </button>
    );
  };
  return (
    <div className={tasks.roomItems + ' ' + css.steps} ref={box}>
      {order.map((id) => step(id, itemProps(id), ghost?.id === id))}
      {ghost && (
        <div className={css.ghost} style={ghostStyle}>
          {step(ghost.id)}
        </div>
      )}
    </div>
  );
}

/** The home screen's apps: tap to open, hold for more (Remove from home screen among them) */
function HomeApps() {
  const apps = useHomeApps();
  const done = useData('taskDone').taskDone;
  // A check-off may have unblocked some: ask again once it has had time to save
  // biome-ignore lint/correctness/useExhaustiveDependencies: run again when what's done changes
  useEffect(() => {
    const t = setTimeout(() => loadApps(true), 1500);
    return () => clearTimeout(t);
  }, [done]);
  if (!apps.length) return null;
  return (
    <nav className={css.apps} aria-label="Apps">
      {apps.map((a) => (
        <button
          key={a.id}
          className={css.app}
          aria-label={a.name}
          onClick={() => openApp(a.id)}
          onContextMenu={(e) => {
            e.preventDefault();
            openAppMenu(a.id);
          }}
        >
          <img src={a.icon} alt="" draggable={false} />
        </button>
      ))}
    </nav>
  );
}
