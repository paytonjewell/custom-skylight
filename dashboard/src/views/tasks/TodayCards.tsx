// The Tasks page of the phone's home screen (app/launcher.ts): what's still to do today for one
// person, as cards to check off (not edit or delete), and the home screen's apps at the bottom.
import { useEffect, useState } from 'react';
import { useData } from '../../data/store';
import { setStepDone, setTaskDone } from '../../data/taskListActions';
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
  const order = (x: DueItem) => (x.overdue ? -1 : SLOTS.findIndex(([slot]) => slot === x.task.slot));
  const left = dueOn(data.tasks, data.taskDone, today, today, data.taskChanges)
    .filter((x) => x.task.who === who && !x.done)
    .sort((a, b) => order(a) - order(b));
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
        {left.map((x) => (
          <Card
            key={x.task.id + x.day}
            x={x}
            today={today}
            checking={pending.isPending(x.task.id + x.day)}
            onCheck={check}
          />
        ))}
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

function Card({
  x,
  today,
  checking,
  onCheck,
}: {
  x: DueItem;
  today: string;
  checking: boolean;
  onCheck: (x: DueItem) => void;
}) {
  const [open, setOpen] = useState(false);
  const data = useData('lists', 'stepDone');
  const t = x.task;
  const steps = t.steps ?? [];
  const done = stepsDone(t, x.day, false, data.stepDone);
  const note = taskNote(x, today, today, data.lists);
  return (
    <div className={checking ? tasks.isDone : undefined}>
      {/* One with steps opens to them: checking off the last completes it */}
      <button
        className={tasks.task + ' ' + css.card}
        aria-expanded={steps.length ? open : undefined}
        onClick={() => (steps.length ? setOpen(!open) : onCheck(x))}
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
      {open && (
        <div className={tasks.roomItems}>
          {steps.map((s) => {
            const on = done.has(s.id);
            return (
              <button
                key={s.id}
                className={tasks.step + (on ? ' ' + tasks.stepDone : '')}
                aria-pressed={on}
                onClick={() => setStepDone(t, s.id, x.day, !on, t.who === 'any' ? null : t.who)}
              >
                <span className={tasks.stepCheck}>{on && <Icon name="check" size={16} />}</span>
                <span className={tasks.stepTitle}>{s.title}</span>
              </button>
            );
          })}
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
