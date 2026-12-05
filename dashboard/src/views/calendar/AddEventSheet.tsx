// Add or edit a Google Calendar event: what, an optional emoji (kept beside the title, not in it), which calendar, who it's for,
// the day, all day or the times, and where. New events go on the default calendar (Calendar settings).
// Who it's for starts as whose the calendar says (names in the title, on one that goes by names) and
// can be changed; a change is kept on the event. The title is saved exactly as typed.
// A new event can repeat, as tasks do (the same "How often", less what Google can't repeat), with an
// end: never, after so many times, or on a day. Google keeps the repeat (src/lib/rrule.ts). Editing or
// deleting an occurrence of a repeating event asks: just this one, or all of them.
import { dayOf, describeRepeat, nextOccurrence, weekdayOf } from '../../lib/repeat';
import { toRRule, type RepeatEnd } from '../../lib/rrule';
import { RepeatPicker } from '../tasks/RepeatPicker';
import { toControls, toRepeat } from '../tasks/repeatControls';
import { Stepper } from '../../ui/Stepper';
import { Chip, DateChip } from '../../ui/Chip';
import { useState } from 'react';
import type { CalEvent, Calendar, EventRecord } from '../../data/types';
import { dataStore, useData } from '../../data/store';
import {
  addCalEvent,
  deleteCalEvent,
  deleteCalSeries,
  editCalEvent,
  editCalSeries,
  restoreCalEvent,
  type EventFields,
} from '../../data/calendarActions';
import { Segmented } from '../../ui/Segmented';
import { SheetHeader } from '../../ui/headers';
import { recordOf, whoFor } from '../../data/calendar';
import { calendarPeople, person } from '../../data/select';
import { addDays, dayStart, sameDay, pad2 } from '../../lib/dates';
import { fmt } from '../../lib/fmt';
import { now as clockNow } from '../../lib/clock';
import { closeSheet, openSheet, toast } from '../../app/ui';
import { EmojiTitle } from '../../ui/EmojiTitle';
import { Avatar } from '../../ui/people';
import { PersonPicker } from '../../ui/PersonPicker';
import { openCalendarSettings } from './CalendarSettings';
import css from './AddEventSheet.module.css';

const TIMES = [
  ['08:00', '8 AM'],
  ['12:00', 'Noon'],
  ['15:30', '3:30 PM'],
  ['16:30', '4:30 PM'],
  ['18:00', '6 PM'],
  ['19:30', '7:30 PM'],
];
const LENGTHS = [
  [30, '30m'],
  [60, '1h'],
  [90, '1½h'],
  [120, '2h'],
] as const;

/** What a new event starts with. `onAdded` lets the calendar jump to its day once it's added. */
interface NewEvent {
  title?: string;
  day?: Date;
  onAdded?: (start: Date) => void;
}
export function openAddEventSheet(start: NewEvent = {}): void {
  openSheet(() => <EventForm {...start} />, { cls: 'sheet--wide' });
}
export function openEditEventSheet(e: CalEvent): void {
  openSheet(() => <EventForm event={e} />, { cls: 'sheet--wide' });
}

/** Delete an event, with Undo; for a repeating one, asks first: just this one, or all of them */
export function removeEvent(e: CalEvent): void {
  const r = recordOf(dataStore.get(), e);
  if (!r) return;
  if (r.series) openSheet(() => <DeleteRepeating r={r} />, { compact: true });
  else deleteOne(r);
}

function deleteOne(r: EventRecord): void {
  deleteCalEvent(r);
  toast(
    <>
      Deleted <b>{r.title}</b>
    </>,
    { icon: 'trash', undo: () => restoreCalEvent(r) },
  );
}

/** Deleting an occurrence of a repeating event: this one (with Undo), or the whole series */
function DeleteRepeating({ r }: { r: EventRecord }) {
  return (
    <div className="sheet-pad">
      <SheetHeader kicker="Repeating event" title={`Delete “${r.title}”?`} />
      <div className="sheet-actions">
        <button className="btn btn--ghost" onClick={closeSheet}>
          Cancel
        </button>
        <button
          className="btn btn--ghost"
          onClick={() => {
            closeSheet();
            deleteOne(r);
          }}
        >
          Just this one
        </button>
        <button
          className="btn btn--danger"
          onClick={() => {
            closeSheet();
            deleteCalSeries(r);
            toast(
              <>
                Deleted every <b>{r.title}</b>
              </>,
              { icon: 'trash' },
            );
          }}
        >
          All of them
        </button>
      </div>
    </div>
  );
}

const hhmm = (d: Date) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const fromMinutes = (m: number) => `${pad2(Math.floor((m % 1440) / 60))}:${pad2(m % 60)}`;
const at = (day: Date, t: string) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutesOf(t));
/** "3:30 PM" */
const timeLabel = (t: string) => fmt.time(at(new Date(2000, 0, 1), t));

function EventForm({ event, title: startTitle = '', onAdded, day: startDay }: { event?: CalEvent } & NewEvent) {
  const data = useData('calendars', 'eventRecords', 'family', 'googleAccounts', 'people');
  const [today] = useState(() => dayStart(clockNow()));
  const record = event ? recordOf(data, event) : undefined;
  /** Calendars it can go on: shown and writable (moving an existing one: same Google account only) */
  const choices = data.calendars.filter(
    (c) =>
      c.shown &&
      c.writable &&
      (!record ||
        (c.account === calOf(data.calendars, record.calendar)?.account &&
          (!record.recurring || c.id === record.calendar))),
  );

  const init = () => {
    if (event) {
      const mins = Math.max(15, Math.round((+event.end - +event.start) / 60000));
      return {
        day: dayStart(event.start),
        allDay: !!event.allDay,
        days: event.allDay ? Math.max(1, Math.round((+dayStart(event.end) - +dayStart(event.start)) / 864e5)) : 1,
        start: hhmm(event.start),
        end: fromMinutes(minutesOf(hhmm(event.start)) + mins),
      };
    }
    return {
      day: startDay && startDay >= today ? dayStart(startDay) : today,
      allDay: false,
      days: 1,
      start: '15:30',
      end: '16:30',
    };
  };
  const first = useState(init)[0];
  // The title as saved in Google (the event's own may have had a leading emoji split off for showing)
  const [title, setTitle] = useState(record?.title ?? event?.title ?? startTitle);
  const [emoji, setEmoji] = useState(record?.emoji ?? '');
  const [calendar, setCalendar] = useState(
    () => record?.calendar ?? (choices.find((c) => c.isDefault) ?? choices[0])?.id ?? '',
  );
  /** People picked here (person ids, or ['family']); null: whose the calendar says */
  const [chosen, setChosen] = useState<string[] | null>(record?.people?.length ? record.people : null);
  const [day, setDay] = useState(first.day);
  const [allDay, setAllDay] = useState(first.allDay);
  const [days, setDays] = useState(first.days);
  const [start, setStart] = useState(first.start);
  const [end, setEnd] = useState(first.end);
  const [loc, setLoc] = useState(event?.loc ?? '');
  const [notes, setNotes] = useState(event?.notes ?? '');
  /** An occurrence of a repeating event: change just it, or every one */
  const [scope, setScope] = useState<'one' | 'all'>('one');
  // Repeating (new events only)
  const [rep, setRep] = useState(() => toControls(null, dayOf(first.day)));
  const [ends, setEnds] = useState<RepeatEnd['kind']>('never');
  const [count, setCount] = useState(10);
  const [until, setUntil] = useState(() => dayOf(addDays(first.day, 90)));
  /** A new day: the repeat's weekday and day of the month follow it, unless they were changed */
  const pickDay = (d: Date) => {
    const was = dayOf(day),
      now = dayOf(d);
    const ow = weekdayOf(was),
      nw = weekdayOf(now);
    setRep((c) => ({
      ...c,
      days: c.days.length === 1 && c.days[0] === ow ? [nw] : c.days,
      monthDay: c.monthDay === Number(was.slice(8)) ? Number(now.slice(8)) : c.monthDay,
      nthDay: c.nthDay === ow ? nw : c.nthDay,
    }));
    setDay(d);
  };

  if (!choices.length) {
    return (
      <div className={'sheet-pad ' + css.add}>
        <div className="label">{event ? 'Edit event' : 'New event'}</div>
        <p className={css.note}>
          {event
            ? 'This event is on a calendar the dashboard can’t change.'
            : data.googleAccounts.length
              ? 'Pick which calendars to show (and one you can add to) in Calendar settings.'
              : 'Connect Google Calendar to add events.'}
        </p>
        <div className="sheet-actions">
          <button className="btn btn--ghost" onClick={closeSheet}>
            Close
          </button>
          {!event && (
            <button
              className="btn btn--solid"
              onClick={() => {
                closeSheet();
                openCalendarSettings();
              }}
            >
              Calendar settings
            </button>
          )}
        </div>
      </div>
    );
  }

  const cal = calOf(data.calendars, calendar);
  const calPeople = calendarPeople(data.people);
  const allIds = calPeople.map((p) => p.id);
  /** Whose the calendar says it is, from the title as it is now */
  const auto = cal ? whoFor({ title }, cal, calPeople) : [];
  const who = chosen ? (chosen.includes('family') ? allIds : chosen) : auto;
  const pickWho = (id: string) => {
    if (id === 'family') return setChosen(['family']);
    // The first tap replaces whose the calendar says; later taps add or remove people
    const now = !chosen || who.length === allIds.length ? [] : who;
    const next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
    setChosen(next.length ? next : null);
  };
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
  /** Kept on the event only when it differs from whose the calendar says ([]: none kept) */
  const people =
    !cal || cal.person === 'none' || !chosen || same(who, auto) ? [] : who.length === allIds.length ? ['family'] : who;

  const length = (minutesOf(end) - minutesOf(start) + 1440) % 1440 || 1440;
  const pickStart = (t: string) => {
    setStart(t);
    setEnd(fromMinutes(minutesOf(t) + length)); // keep the length
  };

  const save = () => {
    const name = title.trim() || 'New event';
    const eventDay = dayOf(day);
    const repeat = !record && rep.mode !== 'once' ? toRepeat({ ...rep, start: eventDay }, eventDay) : null;
    let endDay = until;
    if (endDay < eventDay) endDay = eventDay;
    const end: RepeatEnd =
      ends === 'count'
        ? { kind: 'count', count }
        : ends === 'until'
          ? { kind: 'until', day: endDay }
          : { kind: 'never' };
    const rrule = repeat ? toRRule(repeat, end, allDay) : null;
    // Google counts the event's own day as the first time even when the repeat doesn't land on it
    // ("Tuesdays", added on a Friday): start on the first day it does
    const firstDay = repeat ? nextOccurrence(repeat, eventDay) : null;
    const startDay = firstDay ? new Date(firstDay + 'T00:00:00') : day;
    const s = at(startDay, start);
    // Ends at or before it starts: the end is the next day
    const e = new Date(s.getTime() + length * 60000);
    const f: EventFields = {
      calendar,
      title: name,
      allDay,
      start: allDay ? dayOf(startDay) : s.toISOString(),
      end: allDay ? dayOf(addDays(startDay, days)) : e.toISOString(),
      location: loc.trim(),
      notes: notes.trim(),
      ...(people.length ? { people } : {}),
      ...(emoji ? { emoji } : {}),
    };
    // Switching all day ↔ a time is one occurrence at a time: the form stays open to change it back
    if (record?.series && scope === 'all' && allDay !== record.allDay) {
      toast('Switch between all day and a time one event at a time', { icon: 'calendar' });
      return;
    }
    closeSheet();
    if (record) {
      // Always sent on an edit, so clearing either one reaches Google
      f.people = people;
      f.emoji = emoji;
      const { calendar: to, ...rest } = f;
      if (scope === 'all' && record.series) {
        editCalSeries(record, rest);
        toast(
          <>
            Changed every <b>{name}</b>
          </>,
          { icon: 'calendar' },
        );
        return;
      }
      editCalEvent(record, to !== record.calendar ? { ...rest, calendar: to } : rest);
      return;
    }
    addCalEvent(f, rrule ?? undefined);
    onAdded?.(allDay ? startDay : s);
    toast(
      <>
        Added <b>{name}</b> · {fmt.rel(startDay, clockNow())}
        {allDay ? '' : ' ' + fmt.time(s)}
        {repeat && rrule ? ', ' + describeRepeat(repeat).toLowerCase() : ''}
      </>,
      { icon: 'calendar' },
    );
  };

  const dayChoices = [0, 1, 2, 3, 4].map((i) => addDays(today, i));
  const picked = !dayChoices.some((d) => sameDay(d, day));
  return (
    <div className={'sheet-pad ' + css.add}>
      <div className="label">{event ? 'Edit event' : 'New event'}</div>
      {/* Its own emoji, or else the calendar's (🎂 on Birthdays), which it gets without saving one */}
      <EmojiTitle
        emoji={emoji}
        onEmoji={setEmoji}
        fallback={cal?.emoji || undefined}
        clearable
        title={title}
        onTitle={setTitle}
        placeholder="What’s happening?"
        autoFocus={!event}
      />
      {record?.series ? (
        <>
          <div className="label">This is a repeating event. Change…</div>
          <Segmented
            options={[
              ['one', 'Just this one'],
              ['all', 'All of them'],
            ]}
            value={scope}
            onChange={setScope}
          />
        </>
      ) : record?.recurring ? (
        <p className={css.note}>This is one occurrence of a repeating event; changes apply to this one only.</p>
      ) : null}

      <div className="label">Calendar</div>
      <div className="chips">
        {choices.map((c) => (
          <Chip key={c.id} on={calendar === c.id} className={css.calChip} onClick={() => setCalendar(c.id)}>
            <CalendarMark c={c} />
            {c.name}
          </Chip>
        ))}
      </div>

      {cal && cal.person !== 'none' && (
        <>
          <div className="label">
            Who
            {!chosen && !same(auto, whoFor({ title: '' }, cal, calPeople)) && (
              <span className={css.hint}> · from the name in the title</span>
            )}
          </div>
          <PersonPicker
            people={calPeople}
            everyone={data.family}
            avatarSize={44}
            selected={who.length === allIds.length ? ['family'] : who}
            onPick={pickWho}
          />
        </>
      )}

      <div className="label">Day</div>
      <div className="chips">
        {dayChoices.map((d, i) => (
          <Chip key={dayOf(d)} on={sameDay(d, day)} onClick={() => pickDay(d)}>
            {i < 2 ? fmt.rel(d, today) : fmt.dayShort(d) + ' ' + d.getDate()}
          </Chip>
        ))}
        <DateChip on={picked} value={dayOf(day)} onChange={(v) => v && pickDay(new Date(v + 'T00:00:00'))}>
          {picked ? fmt.dayShort(day) + ', ' + fmt.monthShort(day) + ' ' + day.getDate() : 'Pick a day'}
        </DateChip>
      </div>

      <div className="label">Time</div>
      <div className="chips">
        <Chip on={allDay} onClick={() => setAllDay(true)}>
          All day
        </Chip>
        <Chip on={!allDay} onClick={() => setAllDay(false)}>
          At a time
        </Chip>
      </div>
      {allDay ? (
        <div className="sheet-panel">
          <Stepper value={days} onChange={setDays} max={60} label="days" unit={(n) => (n === 1 ? 'day' : 'days')} />
        </div>
      ) : (
        <div className="sheet-panel">
          <div className="chips">
            {TIMES.map(([t, label]) => (
              <Chip key={t} on={start === t} onClick={() => pickStart(t)}>
                {label}
              </Chip>
            ))}
          </div>
          <div className="chips">
            {LENGTHS.map(([m, label]) => (
              <Chip
                key={m}
                on={length === m}
                className="chip--ghost"
                onClick={() => setEnd(fromMinutes(minutesOf(start) + m))}
              >
                {label}
              </Chip>
            ))}
          </div>
          <div className={css.times}>
            <label>
              <span>Starts</span>
              <input type="time" value={start} required onChange={(e) => e.target.value && pickStart(e.target.value)} />
            </label>
            <label>
              <span>Ends</span>
              <input type="time" value={end} required onChange={(e) => e.target.value && setEnd(e.target.value)} />
            </label>
            <small>
              {timeLabel(start)} – {timeLabel(end)}
              {minutesOf(end) <= minutesOf(start) ? ' (next day)' : ''}
            </small>
          </div>
        </div>
      )}

      {!record && (
        <>
          <RepeatPicker value={rep} onChange={setRep} forEvents />
          {rep.mode !== 'once' && (
            <>
              <div className="label">Ends</div>
              <div className="chips">
                <Chip on={ends === 'never'} onClick={() => setEnds('never')}>
                  Never
                </Chip>
                <Chip on={ends === 'count'} onClick={() => setEnds('count')}>
                  After a number of times
                </Chip>
                <DateChip
                  on={ends === 'until'}
                  value={until}
                  min={dayOf(day)}
                  onChange={(v) => {
                    if (v) setUntil(v);
                    setEnds('until');
                  }}
                >
                  {ends === 'until'
                    ? 'Until ' + fmt.monthShort(new Date(until + 'T00:00:00')) + ' ' + Number(until.slice(8))
                    : 'On a day'}
                </DateChip>
              </div>
              {ends === 'count' && (
                <div className="sheet-panel">
                  <Stepper
                    value={count}
                    onChange={setCount}
                    min={2}
                    max={365}
                    label="times"
                    unit={(n) => (n === 1 ? 'time' : 'times')}
                  />
                </div>
              )}
            </>
          )}
        </>
      )}

      <div className="label">Where</div>
      <input
        className={css.field}
        placeholder="Add a place (optional)"
        value={loc}
        onChange={(e) => setLoc(e.target.value)}
      />
      <div className="label">Notes</div>
      <textarea
        className={css.field}
        rows={2}
        placeholder="Optional"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />

      <div className="sheet-actions">
        {event && (
          <button
            className={'btn btn--ghost ' + css.delete}
            onClick={() => {
              closeSheet();
              removeEvent(event);
            }}
          >
            Delete
          </button>
        )}
        <button className="btn btn--ghost" onClick={closeSheet}>
          Cancel
        </button>
        <button className="btn btn--solid" onClick={save}>
          {event ? 'Save' : 'Add to calendar'}
        </button>
      </div>
    </div>
  );
}

const calOf = (list: Calendar[], id: string) => list.find((c) => c.id === id);

/** A calendar's colour dot and whose it is */
function CalendarMark({ c }: { c: Calendar }) {
  const data = useData('family', 'people');
  return (
    <span className={css.mark}>
      <i style={{ background: c.color }} />
      {data.people.some((p) => p.id === c.person) && <Avatar p={person(data, c.person)} size={22} />}
    </span>
  );
}
