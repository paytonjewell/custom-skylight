// Add or edit a Google Calendar event: what, an optional emoji (kept beside the title, not in it), then its
// options as pills (ui/OptionBar), each opening its controls: which calendar, who it's for, the day (and
// how it repeats), all day or the times, a reminder, where, and a list. New events go on the default calendar (Calendar settings).
// Who it's for starts as whose the calendar says (names in the title, on one that goes by names) and
// can be changed; a change is kept on the event. The title is saved exactly as typed.
// An event can repeat, as tasks do (the same "How often", less what Google can't repeat), with an
// end: never, after so many times, or on a day. Google keeps the repeat (src/lib/rrule.ts). Editing or
// deleting an occurrence of a repeating event asks: just this one, or all of them; "All of them" can
// change the repeat too (read back from Google), and a one-off can be made to repeat.
// It can also send a phone reminder before it starts, and have a list (Lists screen) that goes with it.
import { dayOf, describeRepeat } from '../../lib/repeat';
import { fromRRule, type RepeatEnd } from '../../lib/rrule';
import { RepeatPicker } from '../tasks/RepeatPicker';
import { RepeatEnds } from '../tasks/RepeatEnds';
import { editRepeat, moveRepeatDay, repeatDraft } from '../tasks/repeatControls';
import { eventRepeat, repeatSummary, type SeriesRepeat } from '../tasks/repeatRules';
import { Stepper } from '../../ui/Stepper';
import { Chip, DateChip } from '../../ui/Chip';
import { useEffect, useState } from 'react';
import type { CalEvent, Calendar, EventRecord } from '../../data/types';
import { dataStore, useData } from '../../data/store';
import {
  addCalEvent,
  deleteCalEvent,
  deleteCalSeries,
  editCalEvent,
  editCalSeries,
  repeatCalEvent,
  restoreCalEvent,
  type EventFields,
} from '../../data/calendarActions';
import { Segmented } from '../../ui/Segmented';
import { SheetHeader } from '../../ui/headers';
import { recordOf, whoFor } from '../../data/calendar';
import { calendarPeople, person, phonePeople } from '../../data/select';
import { addDays, dayStart, sameDay, pad2 } from '../../lib/dates';
import { fmt } from '../../lib/fmt';
import { now as clockNow } from '../../lib/clock';
import { closeSheet, openSheet, toast } from '../../app/ui';
import { api } from '../../data/api';
import { addList } from '../../data/taskListActions';
import { EmojiTitle } from '../../ui/EmojiTitle';
import { Avatar } from '../../ui/people';
import { Icon } from '../../ui/Icon';
import { PersonPicker } from '../../ui/PersonPicker';
import { OptionBar } from '../../ui/OptionBar';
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

type SeriesRecurrence =
  | { kind: 'none' }
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'editable'; original: SeriesRepeat };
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
  const data = useData('calendars', 'eventRecords', 'family', 'googleAccounts', 'lists', 'people');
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
  /** An occurrence of a repeating event: change just it, or every one */
  const [scope, setScope] = useState<'one' | 'all'>('one');
  // Repeating: a new event or a one-off; a series' repeat is read from Google below
  const [rep, setRep] = useState(() => repeatDraft(null, dayOf(first.day)));
  const [ends, setEnds] = useState<RepeatEnd['kind']>('never');
  const [count, setCount] = useState(10);
  const [until, setUntil] = useState(() => dayOf(addDays(first.day, 90)));
  const seriesId = record?.series;
  const [series, setSeries] = useState<SeriesRecurrence>({ kind: seriesId ? 'loading' : 'none' });
  // biome-ignore lint/correctness/useExhaustiveDependencies: read once, when the editor opens
  useEffect(() => {
    if (!seriesId || !record) return;
    api.eventRepeat(record.calendar, seriesId).then(
      (r) => {
        const original = r.rrule ? fromRRule(r.rrule, r.start.slice(0, 10)) : null;
        if (!original) {
          setSeries({ kind: 'unavailable' });
          return;
        }
        setSeries({ kind: 'editable', original });
        setRep(repeatDraft(original.repeat, dayOf(first.day)));
        setEnds(original.end.kind);
        if (original.end.kind === 'count') setCount(original.end.count);
        if (original.end.kind === 'until') setUntil(original.end.day);
      },
      () => setSeries({ kind: 'unavailable' }),
    );
  }, []);
  const [remind, setRemind] = useState<number | null>(record?.remind ?? null);
  /** The list that goes with it: a list's id, 'new' (one made on saving, named after the event), or null */
  const [list, setList] = useState<string | null>(record?.list ?? null);
  /** A new day: the repeat's weekday and day of the month follow it, unless they were changed */
  const pickDay = (d: Date) => {
    setRep((draft) => moveRepeatDay(draft, dayOf(day), dayOf(d)));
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

  const remindChoices = remindOptions(allDay, record?.remind);
  /** All day ↔ a time: a reminder there's no such choice for becomes the usual one for the other */
  const pickAllDay = (v: boolean) => {
    setAllDay(v);
    if (remind !== null && !remindOptions(v).some(([m]) => m === remind)) setRemind(v ? -480 : 30);
  };
  /** Whose phones a reminder goes to: its people's, or everyone's */
  const phoneNames = phonePeople(data.people)
    .filter((p) => who.includes(p.id))
    .map((p) => p.name);
  const remindTo =
    phoneNames.length && phoneNames.length < phonePeople(data.people).length
      ? `To ${phoneNames.join(' and ')}’s ${phoneNames.length === 1 ? 'phone' : 'phones'}, if reminders are on.`
      : 'To everyone’s phones that have reminders on.';
  /** The repeat can be set here: a new event, a one-off, or every occurrence of a series it can read */
  const canRepeat = !record?.recurring || (scope === 'all' && series.kind === 'editable');
  /** Choosing Once for a series: it stops after this occurrence */
  const stopping = series.kind === 'editable' && rep.choice.kind === 'once';
  const repeatEnd: RepeatEnd =
    ends === 'count' ? { kind: ends, count } : ends === 'until' ? { kind: ends, day: until } : { kind: ends };

  const save = () => {
    const name = title.trim() || 'New event';
    const recurrence = canRepeat
      ? eventRepeat(rep.choice, repeatEnd, dayOf(day), allDay, series.kind === 'editable' ? series.original : undefined)
      : { kind: 'unchanged' as const };
    const rrule = recurrence.kind === 'unchanged' ? undefined : recurrence.rrule;
    const shift = recurrence.kind === 'repeating' ? recurrence.shift : 0;
    const startDay = addDays(day, shift);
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
      // Notes aren't edited here; an event's own (Google's description) is kept as it is
      notes: event?.notes ?? '',
      ...(people.length ? { people } : {}),
      ...(emoji ? { emoji } : {}),
      ...(remind !== null ? { remind } : {}),
    };
    // Switching all day ↔ a time is one occurrence at a time: the form stays open to change it back
    if (record?.series && scope === 'all' && allDay !== record.allDay) {
      toast('Switch between all day and a time one event at a time', { icon: 'calendar' });
      return;
    }
    closeSheet();
    // A new list for it, named after it
    const listId = list === 'new' ? addList(name, emoji || '📝').id : list;
    if (listId) f.list = listId;
    if (record) {
      // Always sent on an edit, so clearing any of them reaches Google
      f.people = people;
      f.emoji = emoji;
      f.remind = remind;
      f.list = listId;
      const { calendar: to, ...rest } = f;
      if (scope === 'all' && record.series) {
        editCalSeries(record, rest, rrule);
        toast(
          <>
            Changed every <b>{name}</b>
            {recurrence.kind === 'stopping' ? `: last one ${fmt.monthShort(day)} ${day.getDate()}` : ''}
          </>,
          { icon: 'calendar' },
        );
        return;
      }
      if (recurrence.kind === 'repeating' && !record.recurring) {
        repeatCalEvent(record, to !== record.calendar ? { ...rest, calendar: to } : rest, recurrence.rrule);
        toast(
          <>
            <b>{name}</b> now repeats: {describeRepeat(recurrence.repeat).toLowerCase()}
          </>,
          { icon: 'calendar' },
        );
        return;
      }
      editCalEvent(record, to !== record.calendar ? { ...rest, calendar: to } : rest);
      return;
    }
    addCalEvent(f, rrule);
    onAdded?.(allDay ? startDay : s);
    toast(
      <>
        Added <b>{name}</b> · {fmt.rel(startDay, clockNow())}
        {allDay ? '' : ' ' + fmt.time(s)}
        {recurrence.kind === 'repeating' ? ', ' + describeRepeat(recurrence.repeat).toLowerCase() : ''}
      </>,
      { icon: 'calendar' },
    );
  };

  const dayChoices = [0, 1, 2, 3, 4].map((i) => addDays(today, i));
  const picked = !dayChoices.some((d) => sameDay(d, day));
  /** "Today", "Tomorrow", "Fri, Dec 19" */
  const dayLabel = (d: Date) => {
    const diff = Math.round((+dayStart(d) - +today) / 864e5);
    return diff === 0 || diff === 1 ? fmt.rel(d, today) : `${fmt.dayShort(d)}, ${fmt.monthShort(d)} ${d.getDate()}`;
  };
  /** How it repeats, in words (not for one occurrence of a series, whose repeat isn't changed here) */
  const repeatText = canRepeat ? repeatSummary(rep.choice, dayOf(day)) : record?.recurring ? 'Repeats' : null;
  const whoPeople = calPeople.filter((p) => who.includes(p.id));
  const whoNames = whoPeople.map((p) => p.name).join(', ');
  const whoOne = whoPeople.length === 1 ? whoPeople[0] : undefined;
  const listOf = data.lists.find((l) => l.id === list);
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

      <OptionBar
        options={[
          {
            id: 'calendar',
            icon: 'calendar',
            label: 'Calendar',
            value: cal?.name,
            lead: cal ? <i className={css.dot} style={{ background: cal.color }} /> : undefined,
            panel: (
              <div className="chips">
                {choices.map((c) => (
                  <Chip key={c.id} on={calendar === c.id} className={css.calChip} onClick={() => setCalendar(c.id)}>
                    <CalendarMark c={c} />
                    {c.name}
                  </Chip>
                ))}
              </div>
            ),
          },
          cal &&
            cal.person !== 'none' && {
              id: 'who',
              icon: 'person',
              label: 'Who',
              value: who.length === allIds.length ? 'Everyone' : whoNames || null,
              lead: whoOne ? <Avatar p={whoOne} size={26} /> : undefined,
              panel: (
                <>
                  {!chosen && !same(auto, whoFor({ title: '' }, cal, calPeople)) && (
                    <p className={css.hint}>From the name in the title</p>
                  )}
                  <PersonPicker
                    people={calPeople}
                    everyone={data.family}
                    avatarSize={44}
                    selected={who.length === allIds.length ? ['family'] : who}
                    onPick={pickWho}
                  />
                </>
              ),
            },
          {
            id: 'date',
            icon: repeatText ? 'refresh' : 'calendar',
            label: 'Date',
            value: dayLabel(day) + (repeatText ? ' · ' + repeatText : ''),
            panel: (
              <>
                <div className="chips">
                  {dayChoices.map((d) => (
                    <Chip key={dayOf(d)} on={sameDay(d, day)} onClick={() => pickDay(d)}>
                      {dayLabel(d)}
                    </Chip>
                  ))}
                  <DateChip on={picked} value={dayOf(day)} onChange={(v) => v && pickDay(new Date(v + 'T00:00:00'))}>
                    {picked ? dayLabel(day) : 'Pick a day'}
                  </DateChip>
                </div>
                {scope === 'all' && series.kind === 'loading' && <p className={css.note}>Reading how it repeats…</p>}
                {scope === 'all' && series.kind === 'unavailable' && (
                  <p className={css.note}>It repeats in a way only Google Calendar can change.</p>
                )}
                {canRepeat && (
                  <>
                    <RepeatPicker
                      choice={rep.choice}
                      onEdit={(edit) => setRep((draft) => editRepeat(draft, edit))}
                      forEvents
                    />
                    {stopping && (
                      <p className={css.note}>
                        It stops repeating after this one ({fmt.monthShort(day)} {day.getDate()}).
                      </p>
                    )}
                    {rep.choice.kind !== 'once' && (
                      <RepeatEnds
                        ends={ends}
                        onEnds={setEnds}
                        count={count}
                        onCount={setCount}
                        until={until}
                        onUntil={setUntil}
                        min={dayOf(day)}
                      />
                    )}
                  </>
                )}
              </>
            ),
          },
          {
            id: 'time',
            icon: 'clock',
            label: 'Time',
            value: allDay
              ? days > 1
                ? `All day · ${days} days`
                : 'All day'
              : `${timeLabel(start)} – ${timeLabel(end)}${minutesOf(end) <= minutesOf(start) ? ' (next day)' : ''}`,
            panel: (
              <>
                <div className="chips">
                  <Chip on={allDay} onClick={() => pickAllDay(true)}>
                    All day
                  </Chip>
                  <Chip on={!allDay} onClick={() => pickAllDay(false)}>
                    At a time
                  </Chip>
                </div>
                {allDay ? (
                  <div className="sheet-panel">
                    <Stepper
                      value={days}
                      onChange={setDays}
                      max={60}
                      label="days"
                      unit={(n) => (n === 1 ? 'day' : 'days')}
                    />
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
                        <input
                          type="time"
                          value={start}
                          required
                          onChange={(e) => e.target.value && pickStart(e.target.value)}
                        />
                      </label>
                      <label>
                        <span>Ends</span>
                        <input
                          type="time"
                          value={end}
                          required
                          onChange={(e) => e.target.value && setEnd(e.target.value)}
                        />
                      </label>
                    </div>
                  </div>
                )}
              </>
            ),
          },
          {
            id: 'remind',
            icon: 'bell',
            label: 'Remind',
            value: remind !== null ? remindLabel(remind, allDay) : null,
            panel: (
              <>
                <div className="chips">
                  {remindChoices.map(([m, label]) => (
                    <Chip key={String(m)} on={remind === m} onClick={() => setRemind(m)}>
                      {label}
                    </Chip>
                  ))}
                </div>
                {remind !== null && <p className={css.note}>{remindTo}</p>}
              </>
            ),
          },
          {
            id: 'place',
            icon: 'place',
            label: 'Place',
            value: loc.trim() || null,
            panel: (
              <input
                className={css.field}
                placeholder="Where is it?"
                value={loc}
                onChange={(e) => setLoc(e.target.value)}
              />
            ),
          },
          {
            id: 'list',
            icon: 'list',
            label: 'List',
            value: list === 'new' ? 'New list' : listOf ? `${listOf.emoji} ${listOf.title || 'Untitled list'}` : null,
            panel: (
              <>
                <div className="chips">
                  <Chip on={!list} onClick={() => setList(null)}>
                    None
                  </Chip>
                  {data.lists.map((l) => (
                    <Chip key={l.id} on={list === l.id} onClick={() => setList(l.id)}>
                      {l.emoji} {l.title || 'Untitled list'}
                    </Chip>
                  ))}
                  {/* A list of its own, made when it's saved */}
                  <Chip on={list === 'new'} onClick={() => setList('new')}>
                    <Icon name="plus" size={18} /> New list
                  </Chip>
                </div>
                {list === 'new' && (
                  <p className={css.note}>A list called “{title.trim() || 'New event'}”, on the Lists screen.</p>
                )}
                {list && list !== 'new' && !listOf && <p className={css.note}>Its list was deleted.</p>}
              </>
            ),
          },
        ]}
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

/**
 * Reminder choices, in minutes before it starts (all day: before midnight that day). One it already
 * has that isn't among them (set some other way) is kept as a choice too.
 */
function remindOptions(allDay: boolean, has?: number | null): [number | null, string][] {
  const opts: [number | null, string][] = allDay
    ? [
        [null, 'None'],
        [-480, '8 AM that day'],
        [360, '6 PM the day before'],
        [1800, '2 days before'],
      ]
    : [
        [null, 'None'],
        [0, 'When it starts'],
        [10, '10 min before'],
        [30, '30 min before'],
        [60, '1 hour before'],
        [120, '2 hours before'],
        [1440, '1 day before'],
      ];
  if (has != null && !opts.some(([m]) => m === has)) opts.push([has, remindLabel(has, allDay)]);
  return opts;
}

/** A reminder in words: "30 min before", "8 AM that day" */
export function remindLabel(m: number, allDay: boolean): string {
  if (allDay) {
    const at = (mins: number) => fmt.time(new Date(2000, 0, 1, 0, mins));
    if (m <= 0) return at(-m) + ' that day';
    const daysBefore = Math.ceil(m / 1440);
    return `${at(daysBefore * 1440 - m)} ${daysBefore === 1 ? 'the day before' : `${daysBefore} days before`}`;
  }
  if (m === 0) return 'When it starts';
  if (m < 0) return `${-m} min after it starts`;
  if (m % 1440 === 0) return m === 1440 ? '1 day before' : `${m / 1440} days before`;
  if (m % 60 === 0) return m === 60 ? '1 hour before' : `${m / 60} hours before`;
  return `${m} min before`;
}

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
