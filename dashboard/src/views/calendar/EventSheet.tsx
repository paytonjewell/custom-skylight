import type { CalEvent } from '../../data/types';
import { dataStore, useData } from '../../data/store';
import { calendarPeople, evLabel, isFamily, laneName, leaveBy, person } from '../../data/select';
import { describeRepeat } from '../../lib/repeat';
import { addDays, dayStart } from '../../lib/dates';
import { fmt } from '../../lib/fmt';
import { useNow } from '../../lib/clock';
import { closeSheet, go, openSheet, toast } from '../../app/ui';
import { tappable } from '../../ui/tappable';
import { openList } from '../lists/Lists';
import { openTaskSheet } from '../tasks/TaskSheet';
import { setTaskDone } from '../../data/taskListActions';
import { openEditEventSheet, remindLabel, removeEvent } from './AddEventSheet';
import { Icon } from '../../ui/Icon';
import { Avatar, eventStyle, toneStyle } from '../../ui/people';
import { SheetHeader } from '../../ui/headers';
import css from './EventSheet.module.css';

export function openEventSheet(e: CalEvent): void {
  // A task on the calendar: its own sheet, where it can be checked off (tapping it never does that,
  // as it's easy to do by accident when it looks like an event)
  if (e.task) {
    const { id, day, done } = e.task;
    if (!dataStore.get().tasks.some((t) => t.id === id)) return;
    openSheet(() => <TaskOnCalendar e={e} id={id} day={day} done={done} />, {
      cls: 'sheet--bleed ' + css.sheet,
      compact: true,
    });
    return;
  }
  openSheet(() => <EventSheet e={e} />, { cls: 'sheet--bleed ' + css.sheet, compact: true });
}

/** The day it ends on: an all-day event's end is the midnight after its last day (as Google has it) */
const lastDay = (e: CalEvent): Date => dayStart(e.allDay ? addDays(e.end, -1) : new Date(+e.end - 1));
const shortDay = (d: Date) => `${fmt.dayShort(d)}, ${fmt.monthShort(d)} ${d.getDate()}`;

/** The band at the top: the day (or the days, for one that runs over several), the title and the time */
function Band({ e, now }: { e: CalEvent; now: Date }) {
  const last = lastDay(e);
  const days = last > dayStart(e.start);
  return (
    <div className={css.band}>
      <div className="label label--on">
        {days
          ? `${shortDay(e.start)} – ${shortDay(last)}`
          : `${fmt.rel(e.start, now)} · ${fmt.month(e.start)} ${e.start.getDate()}`}
      </div>
      <h2 className="serif">{evLabel(e)}</h2>
      {/* All-day events show no time at all */}
      {!e.allDay && <div className={css.time + ' num'}>{fmt.range(e.start, e.end)}</div>}
    </div>
  );
}

/** A task's occurrence on the calendar: who it's for, how it repeats, its notes; Done and Edit */
function TaskOnCalendar({ e, id, day, done }: { e: CalEvent; id: string; day: string; done: boolean }) {
  const data = useData('ALL', 'family', 'people', 'tasks');
  const now = useNow();
  const t = data.tasks.find((x) => x.id === id);
  if (!t) return null;
  const doneBy = t.who === 'any' ? null : t.who;
  const toggle = () => {
    closeSheet();
    setTaskDone(id, day, !done, doneBy);
    toast(
      <>
        {done ? 'Not done: ' : 'Done: '}
        <b>{t.title}</b>
      </>,
      { icon: 'check', undo: () => setTaskDone(id, day, done, doneBy) },
    );
  };
  const steps = t.steps ?? [];
  return (
    <div className={css.evs} style={eventStyle(data, e)}>
      <Band e={e} now={now} />
      <div className={css.body}>
        <div className={css.row}>
          <Icon name="person" size={28} />
          <b>{laneName(data, t.who)}</b>
        </div>
        {t.repeat && (
          <div className={css.row}>
            <Icon name="tasks" size={28} />
            <b>{describeRepeat(t.repeat)}</b>
          </div>
        )}
        {steps.length > 0 && (
          <div className={css.row}>
            <Icon name="list" size={28} />
            <b>
              {steps.length} {steps.length === 1 ? 'step' : 'steps'}
            </b>
          </div>
        )}
        {t.notes ? <div className={css.notes + ' serif'}>“{t.notes}”</div> : null}
        <div className="sheet-actions">
          <button
            className="btn btn--ghost"
            onClick={() => {
              closeSheet();
              openTaskSheet(t, undefined, undefined, t.repeat ? day : undefined);
            }}
          >
            <Icon name="edit" size={20} /> Edit
          </button>
          <button className="btn btn--solid" onClick={toggle}>
            <Icon name={done ? 'x' : 'check'} size={20} /> {done ? 'Not done' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
}

function EventSheet({ e }: { e: CalEvent }) {
  const data = useData('ALL', 'calendars', 'family', 'lists', 'people');
  const now = useNow();
  const fam = isFamily(data, e);
  // Everyone: the people on the calendar, not a tasks-only profile like "Dashboard"
  const who = fam ? calendarPeople(data.people) : e.people.map((id) => person(data, id));
  const cal = data.calendars.find((c) => c.id === e.calendar);
  const list = e.list ? data.lists.find((l) => l.id === e.list) : undefined;
  const items = list?.items.filter((i) => !i.heading) ?? [];
  return (
    <div className={css.evs} style={eventStyle(data, e)}>
      <Band e={e} now={now} />
      <div className={css.body}>
        {e.travel ? (
          <div className={css.row + ' ' + css.leave}>
            <Icon name="car" size={28} />
            <div>
              <b>Leave by {fmt.time(leaveBy(e))}</b>
              <span>{e.travel} min drive in current traffic</span>
            </div>
          </div>
        ) : null}
        {e.loc ? (
          <div className={css.row}>
            <Icon name="place" size={28} />
            <div>
              <b>{e.loc}</b>
              <span>Tap to send directions to phone</span>
            </div>
          </div>
        ) : null}
        {!e.color && (
          <div className={css.row}>
            <Icon name="person" size={28} />
            <div className={css.people}>
              {who.map((p) => (
                <span key={p.id} className="chip" style={toneStyle(p)}>
                  <Avatar p={p} size={32} />
                  {p.name}
                </span>
              ))}
            </div>
          </div>
        )}
        {e.remind != null && (
          <div className={css.row}>
            <Icon name="bell" size={28} />
            <div>
              <b>{remindLabel(e.remind, !!e.allDay)}</b>
              <span>Reminder on phones</span>
            </div>
          </div>
        )}
        {list && (
          <div
            className={css.row + ' ' + css.tap}
            role="button"
            tabIndex={0}
            {...tappable(() => {
              closeSheet();
              openList(list.id);
              go('lists');
            })}
          >
            <Icon name="list" size={28} />
            <div>
              <b>
                {list.emoji} {list.title || 'Untitled list'}
              </b>
              <span>
                {items.length ? `${items.filter((i) => i.done).length} of ${items.length} done` : 'Empty list'} · Open
              </span>
            </div>
          </div>
        )}
        {cal && (
          <div className={css.row}>
            <Icon name="calendar" size={28} />
            <b>{cal.name}</b>
          </div>
        )}
        {cal?.writable && (
          <div className="sheet-actions">
            <button
              className={'btn btn--ghost ' + css.delete}
              onClick={() => {
                closeSheet();
                removeEvent(e);
              }}
            >
              <Icon name="trash" size={20} /> Delete
            </button>
            <button
              className="btn btn--solid"
              onClick={() => {
                closeSheet();
                openEditEventSheet(e);
              }}
            >
              <Icon name="edit" size={20} /> Edit
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Events that didn't fit side by side in a time slot */
export function openMoreSheet(list: CalEvent[]): void {
  openSheet(() => <MoreSheet list={list} />, { compact: true });
}

function MoreSheet({ list }: { list: CalEvent[] }) {
  const data = useData('ALL', 'family', 'people');
  return (
    <div className="sheet-pad">
      <SheetHeader kicker="Overlapping" title={`${list.length} more events`} />
      <div className={css.moreList}>
        {list.map((e) => (
          <button key={e.id} className={css.moreRow} style={eventStyle(data, e)} onClick={() => openEventSheet(e)}>
            <i />
            <b>{evLabel(e)}</b>
            <span>{fmt.range(e.start, e.end)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
