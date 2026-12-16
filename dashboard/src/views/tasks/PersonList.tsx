// One person's tasks for a day, as rows: a column on the Tasks screen, the person on their own
// (Detail), and their sheet from Today. Rows get what they do from useTaskRows. A task with steps, and a
// room's chores ("By room"), open in place to rows indented under them.
import { useRef, useState } from 'react';
import type { Data, Room } from '../../data/types';
import { useData } from '../../data/store';
import { SLOTS, stepsDone, taskNote, type DoneView, type DueItem } from '../../data/tasks';
import { moveToToday, setStepDone } from '../../data/taskListActions';
import { toast } from '../../app/ui';
import { groupChores } from '../../data/chores';
import { useStore } from '../../lib/store';
import { person } from '../../data/select';
import { dayOf } from '../../lib/repeat';
import { fmtTime } from '../../lib/days';
import { Icon } from '../../ui/Icon';
import { toneStyle } from '../../ui/people';
import { SwipeRow, deleteAction, editAction, laterAction } from '../../ui/SwipeRow';
import { useListMotion } from '../../ui/useListMotion';
import { choreView, habitView, showing, split } from './settings';
import { type RowProps, useTaskDragging } from './useTaskRows';
import css from './Tasks.module.css';

/** Rows on a sheet, which is paper-coloured: cards stand out on it (PersonTasksSheet) */
export const SHEET_LIST = css.sheetList;

interface ListProps {
  who: string;
  day: string;
  items: DueItem[];
  sections: string[] | null;
  show: DoneView;
  rowProps: (x: DueItem) => RowProps;
}

/**
 * One person's list for a day: habits, then tasks by part of the day (Anytime last), or habits among
 * the tasks in their parts of the day (the Habits setting). A column on the Tasks screen, and the sheet
 * from their ring on Today.
 */
export function PersonList({
  who,
  day,
  items,
  sections,
  show,
  rowProps,
  className,
}: ListProps & { className?: string }) {
  const habits = split(
    items,
    sections,
    show,
    useStore(habitView, (v) => v),
  ).shownHabits;
  // Rows and parts of the day come and go smoothly
  const box = useRef<HTMLDivElement>(null);
  useListMotion(box);
  return (
    <div className={className} ref={box}>
      <OverdueGroup items={items} sections={sections} show={show} rowProps={rowProps} />
      {habits.length > 0 && (
        <div className={css.group} data-drop={who + '|habits'} data-id="habits">
          <div className={css.groupLabel}>Habits</div>
          {habits.map((x) => (
            <HabitRow key={x.task.id} x={x} {...rowProps(x)} />
          ))}
        </div>
      )}
      <SlotGroups
        who={who}
        day={day}
        items={items}
        sections={sections}
        show={show}
        rowProps={rowProps}
        habits={habits.length}
      />
    </div>
  );
}

/** One person on their own: tasks by part of the day on the left, habits on the right (stacked on phones) */
export function Detail({
  data,
  who,
  day,
  items,
  sections,
  show,
  rowProps,
}: ListProps & { data: Pick<Data, 'people' | 'family'> }) {
  const p = person(data, who);
  const view = useStore(habitView, (v) => v);
  const habits = split(items, sections, show, view).shownHabits;
  const tasksBox = useRef<HTMLDivElement>(null);
  const habitsBox = useRef<HTMLElement>(null);
  useListMotion(tasksBox);
  useListMotion(habitsBox);
  // With habits in the day, they're among the tasks on the left and there's no panel
  const habitPanel = view === 'apart' && showing(sections, 'habits') && (
    <aside className={css.detailHabits} data-drop={who + '|habits'} ref={habitsBox}>
      <div className={css.groupLabel}>Habits</div>
      {habits.length ? (
        habits.map((x) => <HabitRow key={x.task.id} x={x} {...rowProps(x)} />)
      ) : (
        <p className={css.none}>
          {!items.some((x) => x.task.habit) ? 'No habits today' : show === 'done' ? 'None done yet' : 'All done'}
        </p>
      )}
    </aside>
  );
  return (
    <div className={css.detail} style={toneStyle(p)} data-lane={who}>
      <div className={css.detailTasks} ref={tasksBox}>
        <OverdueGroup items={items} sections={sections} show={show} rowProps={rowProps} />
        <SlotGroups who={who} day={day} items={items} sections={sections} show={show} rowProps={rowProps} habits={0} />
      </div>
      {habitPanel}
    </div>
  );
}

/**
 * Tasks still waiting from an earlier day, at the top of the list, with a button that moves them all to
 * today (they then show in their part of the day). Only on today's list, where overdue ones show.
 */
function OverdueGroup({
  items,
  sections,
  show,
  rowProps,
}: Pick<ListProps, 'items' | 'sections' | 'show' | 'rowProps'>) {
  const late = split(
    items,
    sections,
    show,
    useStore(habitView, (v) => v),
  ).shownTasks.filter((x) => x.overdue && !x.done);
  if (!late.length) return null;
  const today = dayOf(new Date());
  const moveAll = () => {
    const undo = moveToToday(late, today);
    toast(<>Moved {late.length === 1 ? <b>{late[0].task.title}</b> : `${late.length} tasks`} to today</>, {
      icon: 'later',
      undo,
    });
  };
  return (
    <div className={css.group} data-id="overdue">
      <div className={css.groupLabel + ' ' + css.overdueLabel}>
        <span>Overdue</span>
        <button
          className={'icon-btn ' + css.moveAll}
          aria-label="Move all to today"
          title="Move all to today"
          onClick={moveAll}
        >
          <Icon name="later" size={18} />
        </button>
      </div>
      {late.map((x) => (
        <ItemRow key={x.task.id} x={x} viewing={x.day} rowProps={rowProps} />
      ))}
    </div>
  );
}

/**
 * The tasks by part of the day (habits among them, when that's the setting), then a line when there's
 * nothing (or nothing done) and "All done!". `habits`: how many habit rows show beside them, which
 * count as something to do.
 */
function SlotGroups({ who, day, items, sections, show, rowProps, habits }: ListProps & { habits: number }) {
  const { tasks, all, shownTasks } = split(
    items,
    sections,
    show,
    useStore(habitView, (v) => v),
  );
  const habitRows = habits + shownTasks.filter((x) => x.task.habit).length;
  const dragging = useTaskDragging();
  const rooms = useData('rooms').rooms;
  const byRoom = useStore(choreView, (v) => v) === 'rooms';
  return (
    <>
      {SLOTS.map(([slot, label]) => {
        // Overdue ones are in their own section at the top (OverdueGroup)
        const group = shownTasks.filter((x) => x.task.slot === slot && !x.overdue);
        // While a task is dragged, empty parts of the day show too, as places to drop it
        if (!group.length && !(dragging && showing(sections, slot))) return null;
        return (
          <div key={slot} className={css.group} data-drop={who + '|' + slot} data-id={'slot:' + slot}>
            <div className={css.groupLabel}>{label}</div>
            {(byRoom ? groupChores(group, rooms) : group.map((item) => ({ item }))).map((r) =>
              'room' in r ? (
                <RoomRow key={'room:' + r.room.id} room={r.room} items={r.items} viewing={day} rowProps={rowProps} />
              ) : r.item.task.habit ? (
                <HabitRow key={r.item.task.id} x={r.item} {...rowProps(r.item)} />
              ) : (
                <ItemRow key={r.item.task.id} x={r.item} viewing={day} rowProps={rowProps} />
              ),
            )}
            {!group.length && <div className={css.dropHere}>Drop here</div>}
          </div>
        );
      })}
      {!habitRows && !tasks.length && <p className={css.none}>Nothing to do</p>}
      {show === 'done' && !habitRows && !shownTasks.length && tasks.length > 0 && (
        <p className={css.none}>Nothing done yet</p>
      )}
      {all && show !== 'done' && (
        <div className={css.allDone + ' serif'}>
          All done<i>!</i>
        </div>
      )}
    </>
  );
}

/** SwipeRow's props for a task or habit row: Edit behind the start; Delete (and Later) behind the end */
function swipeRowProps(id: string, title: string, r: Omit<RowProps, 'checking' | 'streak'>) {
  return {
    open: r.open,
    onOpenChange: r.onOpenChange,
    onTap: r.onTap,
    disabled: r.lifted,
    start: [editAction(title, r.onEdit)],
    end: [deleteAction(title, r.onDelete), ...(r.onLater ? [laterAction(title, r.onLater)] : [])],
    rowProps: { ...r.drag, 'data-id': id, 'data-drop': r.drop, 'data-drop-sides': r.drop ? '' : undefined },
  };
}

/**
 * A room's chores in the day's list, together ("By room" in the settings): the room, what's left to
 * do in it and how many are done. Tapping it opens its chores here, as ordinary rows.
 */
function RoomRow({
  room,
  items,
  viewing,
  rowProps,
}: {
  room: Room;
  items: DueItem[];
  viewing: string;
  rowProps: (x: DueItem) => RowProps;
}) {
  const [open, setOpen] = useState(false);
  const done = items.filter((x) => x.done).length;
  const left = items.filter((x) => !x.done).map((x) => x.task.title);
  return (
    <div className={css.room + (open ? ' ' + css.roomOpen : '')} data-id={'room:' + room.id}>
      <button
        className={css.task + ' ' + css.roomHead + (left.length ? '' : ' ' + css.isDone)}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className={css.mark}>
          {room.emoji || '🏠'}
          <span className={css.check}>
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
              <path d="M5 12.5l4.5 4.5L19 7" />
            </svg>
          </span>
        </span>
        <span className={css.text}>
          <b>{room.name}</b>
          <small className={css.note}>{left.length ? left.join(', ') : 'All done'}</small>
        </span>
        <span className={css.count + ' num'}>
          {done}/{items.length}
        </span>
        <Icon name={open ? 'up' : 'down'} size={18} className={css.roomChevron} />
      </button>
      {open && (
        <div className={css.roomItems}>
          {items.map((x) => (
            <ItemRow key={x.task.id} x={x} viewing={viewing} inRoom rowProps={rowProps} />
          ))}
        </div>
      )}
    </div>
  );
}

/** The bolt before a Must do task's title, the same one as its switch in the editor */
export function MustMark() {
  return (
    <span className={css.must} role="img" aria-label="Must do" title="Must do">
      <Icon name="bolt" size={15} />
    </span>
  );
}

/** A task's row: one with steps opens to them; any other checks off when tapped */
function ItemRow({
  x,
  viewing,
  inRoom,
  rowProps,
}: {
  x: DueItem;
  viewing: string;
  inRoom?: boolean;
  rowProps: (x: DueItem) => RowProps;
}) {
  return x.task.steps?.length ? (
    <StepsRow x={x} viewing={viewing} inRoom={inRoom} {...rowProps(x)} />
  ) : (
    <TaskRow x={x} viewing={viewing} inRoom={inRoom} {...rowProps(x)} />
  );
}

/**
 * A task with steps: tapping it opens its steps under it (swiping still edits, deletes or moves it).
 * Checking off the last step completes it; the count says how many are done.
 */
function StepsRow({
  x,
  viewing: _viewing,
  inRoom,
  checking: _checking,
  streak: _streak,
  ...swipe
}: { x: DueItem; viewing: string; inRoom?: boolean } & RowProps) {
  const [open, setOpen] = useState(false);
  const data = useData('rooms', 'stepDone');
  const t = x.task;
  const steps = t.steps ?? [];
  const done = stepsDone(t, x.day, !!x.done, data.stepDone);
  const left = steps.filter((s) => !done.has(s.id)).map((s) => s.title);
  const room = !inRoom && t.room ? data.rooms.find((r) => r.id === t.room) : undefined;
  const by = t.who === 'any' ? null : t.who;
  return (
    <div className={css.room} data-id={t.id}>
      <SwipeRow
        {...swipeRowProps(t.id, t.title, { ...swipe, onTap: () => setOpen(!open) })}
        className={(x.done ? css.isDone : '') + (swipe.lifted ? ' ' + css.lifted : '')}
        slideClass={css.task}
      >
        <span className={css.mark}>
          {t.emoji || <Icon name="list" size={22} />}
          <span className={css.check}>
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
              <path d="M5 12.5l4.5 4.5L19 7" />
            </svg>
          </span>
        </span>
        <span className={css.text}>
          <b>
            {t.must && <MustMark />}
            {t.title}
          </b>
          <small className={css.note}>
            {room ? `${room.emoji} ${room.name} · ` : ''}
            {left.length ? left.join(', ') : 'All done'}
          </small>
        </span>
        <span className={css.count + ' num'}>
          {done.size}/{steps.length}
        </span>
        <Icon name={open ? 'up' : 'down'} size={18} className={css.roomChevron} />
      </SwipeRow>
      {open && (
        <div className={css.roomItems}>
          {steps.map((s) => {
            const on = done.has(s.id);
            return (
              <button
                key={s.id}
                className={css.step + (on ? ' ' + css.stepDone : '')}
                aria-pressed={on}
                onClick={() => setStepDone(t, s.id, x.day, !on, by)}
              >
                <span className={css.stepCheck}>{on && <Icon name="check" size={16} />}</span>
                <span className={css.stepTitle}>{s.title}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function TaskRow({
  x,
  viewing,
  inRoom,
  checking,
  streak: _streak,
  ...swipe
}: { x: DueItem; viewing: string; inRoom?: boolean } & RowProps) {
  const t = x.task;
  const done = !!x.done || checking;
  const today = dayOf(new Date());
  // A reminder from a list item names the list
  const data = useData('lists', 'rooms');
  const list = data.lists.find((l) => l.id === t.listId);
  // A chore names its room, unless it's showing under it
  const room = !inRoom && t.room ? data.rooms.find((r) => r.id === t.room) : undefined;
  // The words are shared with the phone widget (taskNote). Overdue shows just when it was from, with
  // no alarm colour: it's waiting, not failed.
  const note = taskNote(x, today, viewing, data.lists);
  const sub = note && (
    <>
      {note.icon && <Icon name={note.icon} size={13} />}
      {note.text}
    </>
  );
  // Its phone reminder's time (list reminders already show a bell)
  const at =
    t.remind && !done ? (
      <>
        {!list && <Icon name="bell" size={13} />}
        {fmtTime(t.remind)}
      </>
    ) : null;
  return (
    <SwipeRow
      {...swipeRowProps(t.id, t.title, swipe)}
      className={(done ? css.isDone : '') + (swipe.lifted ? ' ' + css.lifted : '')}
      slideClass={css.task + (t.emoji ? '' : ' ' + css.plain)}
    >
      {/* No emoji: no box at all, just the text (done shows as struck through) */}
      {t.emoji && (
        <span className={css.mark}>
          {t.emoji}
          <span className={css.check}>
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
              <path d="M5 12.5l4.5 4.5L19 7" />
            </svg>
          </span>
        </span>
      )}
      <span className={css.text}>
        <b>
          {t.must && <MustMark />}
          {t.title}
        </b>
        {(room || sub || at) && (
          // Each in one piece; the time goes under when they don't fit side by side (Tasks.module.css .meta)
          <small className={css.meta}>
            <span>
              {room && (
                <span>
                  {room.emoji} {room.name}
                </span>
              )}
              {sub && <span>{sub}</span>}
              {at && <span className={css.at}>{at}</span>}
            </span>
          </small>
        )}
        {t.notes && <small className={css.note}>{t.notes}</small>}
      </span>
      {/* No emoji box to turn into a check: a tick at the end says it's done */}
      {!t.emoji && done && <Icon name="check" size={20} className={css.doneTick} />}
    </SwipeRow>
  );
}

function HabitRow({ x, checking, streak, ...swipe }: { x: DueItem } & RowProps) {
  const t = x.task;
  const done = !!x.done || checking;
  return (
    <SwipeRow
      {...swipeRowProps(t.id, t.title, swipe)}
      className={(done ? css.isDone : '') + (swipe.lifted ? ' ' + css.lifted : '')}
      slideClass={css.habit + (t.emoji ? '' : ' ' + css.plain)}
    >
      {t.emoji && <span className={css.habitMark}>{done ? <Icon name="check" size={20} /> : t.emoji}</span>}
      <span className={css.habitName}>
        {t.must && <MustMark />}
        {t.title}
      </span>
      {streak > 1 && (
        <span className={css.streak} title={`${streak} in a row`}>
          <Icon name="flame" size={15} />
          <span className="num">{streak}</span>
        </span>
      )}
      {/* So many times a week: how many this week, of how many */}
      <span className={css.count + ' num'}>
        {x.week ? `${x.week.done + (checking && !x.done ? 1 : 0)}/${x.week.times}` : `${done ? 1 : 0}/1`}
      </span>
    </SwipeRow>
  );
}
