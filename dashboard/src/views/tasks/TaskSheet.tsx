// Add or edit a task: what, then its options as pills (ui/OptionBar), each opening its controls: who,
// the date or how often (and until when), when in the day, a reminder, which room it's a chore in, its
// steps and notes; showing on the calendar and tracking as a habit switch on in place. The common
// repeats are one tap (Once, Daily, Weekdays, Weekly, Monthly); the rest (every few days, weeks or
// months; the 1st Thursday, or the day before it) are under Custom. Repeats can count from the due
// date (the calendar) or from when it was last done ("1 week after it's done"). Opened from one day's
// row, a repeating task can be changed just that once (who, part of the day, which day, reminder; or
// skipped) or every time. Its title and emoji are always the task's, every time.
import { Chip, DateChip } from '../../ui/Chip';
import { useState } from 'react';
import type { Slot, Step, Task } from '../../data/types';
import { useData } from '../../data/store';
import {
  addTask,
  changeOccurrence,
  deleteTask,
  editTask,
  restoreTask,
  setTaskChange,
  type TaskFields,
} from '../../data/taskListActions';
import { SLOTS, withChange } from '../../data/tasks';
import { Segmented } from '../../ui/Segmented';
import { dayOf, describeRepeat, shiftDay } from '../../lib/repeat';
import type { RepeatEnd } from '../../lib/rrule';
import { now as clockNow } from '../../lib/clock';
import { fmtDate, fmtDateShort } from '../../lib/days';
import { peopleWithPhones, usePush } from '../../data/push';
import { closeSheet, dismissSheet, go, openSheet, toast } from '../../app/ui';
import { openList } from '../lists/Lists';
import { PersonPicker } from '../../ui/PersonPicker';
import { EmojiTitle } from '../../ui/EmojiTitle';
import { RepeatPicker } from './RepeatPicker';
import { editRepeat, repeatDraft } from './repeatControls';
import { canEndAfterCount, laterDay, taskRepeat } from './repeatRules';
import { RepeatEnds, type EndKind } from './RepeatEnds';
import { StepsEditor } from './StepsEditor';
import { ToggleRow } from '../../ui/ToggleRow';
import { OptionBar } from '../../ui/OptionBar';
import { Avatar } from '../../ui/people';
import type { IconName } from '../../ui/icons';
import { fmt } from '../../lib/fmt';
import { atTime } from '../../lib/dates';
import css from './TaskSheet.module.css';
import { phonePeople } from '../../data/select';
import { taskPickerPeople } from './settings';

/** A reminder's time when it's first turned on, by part of the day */
const REMIND_AT: Record<Slot, string> = { morning: '08:00', afternoon: '13:00', evening: '18:00', anytime: '09:00' };
const SLOT_ICON: Record<Slot, IconName> = { morning: 'sun', afternoon: 'partly', evening: 'moon', anytime: 'clock' };

/**
 * `back`: what to reopen once the editor closes (saved, cancelled or deleted), e.g. a person's sheet.
 * `occurrence`: the due day of the row it was opened from, so a repeating task can be changed just then.
 */
export function openTaskSheet(
  task?: Task,
  defaults?: Partial<TaskFields>,
  back?: () => void,
  occurrence?: string,
): void {
  openSheet(() => <TaskSheet task={task} defaults={defaults} occurrence={occurrence} />, {
    cls: 'sheet--wide',
    onClose: back,
  });
}

function TaskSheet({
  task,
  defaults,
  occurrence,
}: {
  task?: Task;
  defaults?: Partial<TaskFields>;
  occurrence?: string;
}) {
  const data = useData('family', 'lists', 'people', 'rooms', 'taskChanges');
  const [today] = useState(() => dayOf(clockNow()));
  /** A repeating task opened from one day's row: that occurrence's due day */
  const occ = task?.repeat && occurrence ? occurrence : null;
  const oneChange = occ ? data.taskChanges.find((c) => c.task === task!.id && c.day === occ) : undefined;
  /** This time only, or every time (the task itself) */
  const [scope, setScope] = useState<'one' | 'all'>('all');
  const one = !!occ && scope === 'one';

  const [title, setTitle] = useState(task?.title ?? defaults?.title ?? '');
  const [who, setWho] = useState(task?.who ?? defaults?.who ?? 'any');
  const [due, setDue] = useState<string | null>(task?.due ?? defaults?.due ?? null);
  // A new chore (from a room) counts its repeat from when it's done, as chores wear from then
  const [often, setOften] = useState(() =>
    repeatDraft(task?.repeat ?? null, today, !task && defaults?.room ? 'done' : 'due'),
  );
  const [ends, setEnds] = useState<EndKind>(task?.repeat?.until ? 'until' : 'never');
  const [endCount, setEndCount] = useState(10);
  const [until, setUntil] = useState(task?.repeat?.until ?? shiftDay(today, 30));
  const [notes, setNotes] = useState(task?.notes ?? '');
  const [room, setRoom] = useState<string | null>(task?.room ?? defaults?.room ?? null);
  const [steps, setSteps] = useState<Step[]>(task?.steps ?? []);
  /** A chore wears out from when it was last done, so giving a task a room counts its repeat from then */
  const pickRoom = (id: string | null) => {
    if (id && !room) setOften((draft) => editRepeat(draft, { kind: 'basis', value: 'done' }));
    setRoom(id);
  };
  const [slot, setSlot] = useState<Slot>(task?.slot ?? defaults?.slot ?? 'anytime');
  const [habit, setHabit] = useState(task?.habit ?? defaults?.habit ?? false);
  const [emoji, setEmoji] = useState(task?.emoji ?? defaults?.emoji ?? '');
  const [onCalendar, setOnCalendar] = useState(task?.onCalendar ?? defaults?.onCalendar ?? false);
  const [remind, setRemind] = useState<string | null>(task?.remind ?? null);
  const [notify, setNotify] = useState<string[]>(task?.notify ?? []);
  const [must, setMust] = useState(task?.must ?? defaults?.must ?? false);
  // Just this occurrence: starting from how it is this time
  const [oneState] = useState(() => (task && occ ? withChange(task, oneChange) : null));
  const [oneWho, setOneWho] = useState(oneState?.who ?? 'any');
  const [oneSlot, setOneSlot] = useState<Slot>(oneState?.slot ?? 'anytime');
  const [oneRemind, setOneRemind] = useState<string | null>(oneState?.remind ?? null);
  const [oneNotify, setOneNotify] = useState<string[]>(oneState?.notify ?? []);
  const [oneDay, setOneDay] = useState(oneChange?.moveTo ?? occ ?? today);
  // The controls both ways share, pointed at this time's values or the task's
  const W = one ? oneWho : who;
  const setW = one ? setOneWho : setWho;
  const S = one ? oneSlot : slot;
  const setS = one ? setOneSlot : setSlot;
  const R = one ? oneRemind : remind;
  const setR = one ? setOneRemind : setRemind;
  const N = one ? oneNotify : notify;
  const setN = one ? setOneNotify : setNotify;
  const myPerson = usePush((s) => s.person);
  usePush((s) => s.info); // re-render when who has phones loads
  const phones = peopleWithPhones();
  /** People a reminder can go to (not pets) */
  const humans = phonePeople(data.people);
  const turnOnRemind = () => {
    setR(REMIND_AT[S]);
    // To the person it's for if they're a person; otherwise whoever's phone this is
    if (!N.length) {
      const forWho = humans.find((p) => p.id === W)?.id ?? myPerson;
      setN(forWho ? [forWho] : []);
    }
  };
  const noPhone = N.filter((id) => !phones.includes(id));
  /** The list this is a reminder from (if it still exists) */
  const fromList = data.lists.find((l) => l.id === (task?.listId ?? defaults?.listId));

  const repeatStart = task?.repeat?.start ?? today;
  const canCount = canEndAfterCount(often.choice);
  /** Counting from today, or from its start if that's later */
  const from = laterDay(today, repeatStart);
  const repeatEnd: RepeatEnd =
    ends === 'count' ? { kind: ends, count: endCount } : ends === 'until' ? { kind: ends, day: until } : { kind: ends };
  const repeat = taskRepeat(often.choice, task?.repeat ?? null, today, repeatEnd);

  const save = () => {
    if (task && occ && one) {
      closeSheet();
      // The title and emoji are the task's, every time
      const name = title.trim() || task.title;
      if (name !== task.title || emoji !== task.emoji) editTask(task.id, { title: name, emoji });
      const was = changeOccurrence(task.id, occ, {
        who: oneWho,
        slot: oneSlot,
        remind: oneRemind && oneNotify.length ? oneRemind : null,
        notify: oneRemind ? oneNotify : [],
        moveTo: oneDay !== occ ? oneDay : undefined,
      });
      toast(
        <>
          Changed <b>{name}</b> for {fmtDate(occ)}
        </>,
        { icon: 'check', undo: () => setTaskChange(task.id, occ, was) },
      );
      return;
    }
    const f: TaskFields = {
      title: title.trim() || 'New task',
      emoji,
      who,
      repeat,
      due: repeat ? null : due,
      slot,
      time: task?.time ?? null,
      habit: !!repeat && habit, // a habit needs a repeat to keep a streak
      onCalendar,
      remind: remind && notify.length ? remind : null,
      notify: remind ? notify : [],
      listId: task?.listId ?? defaults?.listId ?? null,
      listItemId: task?.listItemId ?? defaults?.listItemId ?? null,
      notes: notes.trim(),
      room: room && data.rooms.some((r) => r.id === room) ? room : null,
      // Habit rows don't show steps
      steps: repeat && habit ? (task?.steps ?? []) : steps,
      must,
    };
    closeSheet();
    if (task) {
      editTask(task.id, f);
      return;
    }
    const t = addTask(f);
    toast(
      <>
        Added <b>{t.title}</b>
      </>,
      { icon: 'check', undo: () => deleteTask(t.id) },
    );
  };

  const remove = () => {
    if (!task) return;
    closeSheet();
    // Just this time: skip it
    if (occ && one) {
      const was = changeOccurrence(task.id, occ, { skip: true });
      toast(
        <>
          Skipped <b>{task.title}</b> for {fmtDate(occ)}
        </>,
        { icon: 'later', undo: () => setTaskChange(task.id, occ, was) },
      );
      return;
    }
    const gone = deleteTask(task.id);
    if (gone)
      toast(
        <>
          Deleted <b>{task.title}</b>
        </>,
        { icon: 'trash', undo: () => restoreTask(gone.task, gone.done, gone.changes) },
      );
  };

  const tomorrow = shiftDay(today, 1);
  const dayName = (d: string) => (d === today ? 'Today' : d === tomorrow ? 'Tomorrow' : fmtDateShort(d));
  const whoPerson = W === 'any' ? undefined : data.people.find((p) => p.id === W);
  const roomOf = data.rooms.find((r) => r.id === room);

  return (
    <div className={'sheet-pad ' + css.sheet}>
      <div className="label">
        {task ? (fromList ? 'Edit reminder' : 'Edit task') : fromList ? 'New reminder' : 'New task'}
      </div>
      <EmojiTitle
        emoji={emoji}
        onEmoji={setEmoji}
        clearable
        title={title}
        onTitle={setTitle}
        placeholder="What needs doing?"
        autoFocus={!task}
      />
      {fromList && (
        <div className={css.from}>
          <span>From</span>
          <b>
            {fromList.emoji} {fromList.title || 'Untitled list'}
          </b>
          <button
            className="btn btn--ghost"
            onClick={() => {
              // Off to the list: don't go back to a sheet this editor was opened from
              dismissSheet();
              openList(fromList.id);
              go('lists');
            }}
          >
            Open list
          </button>
        </div>
      )}

      {occ && (
        <>
          <div className="label">This repeats. Change…</div>
          <Segmented
            options={[
              ['one', `Just this one (${fmtDateShort(occ)})`],
              ['all', 'Every time'],
            ]}
            value={scope}
            onChange={setScope}
          />
          {one && <p className={css.hint}>The name and emoji stay the same every time.</p>}
        </>
      )}

      <OptionBar
        options={[
          {
            id: 'who',
            icon: 'person',
            label: 'Who',
            value: whoPerson?.name,
            lead: whoPerson ? <Avatar p={whoPerson} size={26} /> : undefined,
            panel: (
              <PersonPicker
                {...taskPickerPeople(data)}
                everyone={data.family}
                everyoneLabel="Anyone"
                selected={[W === 'any' ? 'family' : W]}
                onPick={(id) => setW(id === 'family' ? 'any' : id)}
              />
            ),
          },
          one && occ
            ? {
                id: 'day',
                icon: 'calendar',
                label: 'Day',
                value: oneDay !== occ ? 'Moved to ' + fmtDateShort(oneDay) : fmtDateShort(occ),
                panel: (
                  <div className="chips">
                    <Chip on={oneDay === occ} onClick={() => setOneDay(occ)}>
                      {fmtDateShort(occ)}
                    </Chip>
                    <DateChip on={oneDay !== occ} value={oneDay} onChange={(v) => v && setOneDay(v)}>
                      {oneDay !== occ ? 'Moved to ' + fmtDateShort(oneDay) : 'Move to another day'}
                    </DateChip>
                  </div>
                ),
              }
            : {
                id: 'date',
                icon: repeat ? 'refresh' : 'calendar',
                label: 'Date',
                value: repeat ? describeRepeat(repeat) : due ? dayName(due) : null,
                panel: (
                  <>
                    <RepeatPicker
                      choice={often.choice}
                      onEdit={(edit) => setOften((draft) => editRepeat(draft, edit))}
                    />
                    {/* A one-off's due day */}
                    {!repeat && (
                      <>
                        <div className="label">Day</div>
                        <div className="chips">
                          <Chip on={!due} onClick={() => setDue(null)}>
                            Whenever
                          </Chip>
                          <Chip on={due === today} onClick={() => setDue(today)}>
                            Today
                          </Chip>
                          <Chip on={due === tomorrow} onClick={() => setDue(tomorrow)}>
                            Tomorrow
                          </Chip>
                          <DateChip
                            on={!!due && due !== today && due !== tomorrow}
                            value={due ?? ''}
                            min={today}
                            onChange={(v) => setDue(v || null)}
                          >
                            {due && due !== today && due !== tomorrow ? fmtDateShort(due) : 'Pick a day'}
                          </DateChip>
                        </div>
                      </>
                    )}
                    {repeat && (
                      <RepeatEnds
                        ends={ends === 'count' && !canCount ? 'never' : ends}
                        onEnds={setEnds}
                        count={endCount}
                        onCount={setEndCount}
                        until={until}
                        onUntil={setUntil}
                        min={from}
                        allowCount={canCount}
                      />
                    )}
                    {repeat && <p className={css.summary}>{describeRepeat(repeat)}</p>}
                  </>
                ),
              },
          {
            id: 'slot',
            icon: SLOT_ICON[S],
            label: 'Time of day',
            value: S === 'anytime' ? null : SLOTS.find(([id]) => id === S)?.[1],
            panel: (
              <div className="chips">
                {SLOTS.map(([id, label]) => (
                  <Chip key={id} on={S === id} onClick={() => setS(id)}>
                    {label}
                  </Chip>
                ))}
              </div>
            ),
          },
          {
            id: 'remind',
            icon: 'bell',
            label: 'Remind',
            value: R ? fmt.time(atTime(R, clockNow())) : null,
            panel: (
              <>
                <ToggleRow
                  className={css.panelToggle}
                  title="Remind on phones"
                  hint={R ? 'A notification when it’s due, unless it’s done' : 'Send a notification when it’s due'}
                  checked={!!R}
                  onChange={(on) => (on ? turnOnRemind() : setR(null))}
                />
                {R && (
                  <div className="sheet-panel">
                    <div className={css.basis}>
                      <span>At</span>
                      <input
                        className={css.time}
                        type="time"
                        value={R}
                        required
                        onChange={(e) => e.target.value && setR(e.target.value)}
                      />
                    </div>
                    <div className={css.basis}>
                      <span>Send to</span>
                    </div>
                    <PersonPicker
                      people={humans}
                      avatarSize={44}
                      selected={N}
                      onPick={(id) => setN((n) => (n.includes(id) ? n.filter((x) => x !== id) : [...n, id]))}
                    />
                    {!N.length ? (
                      <p className={css.hint}>Pick who gets the reminder.</p>
                    ) : (
                      noPhone.length > 0 && (
                        <p className={css.hint}>
                          {noPhone.map((id) => humans.find((p) => p.id === id)?.name ?? id).join(' and ')}{' '}
                          {noPhone.length === 1 ? 'hasn’t' : 'haven’t'} turned on reminders on a phone yet (Settings →
                          This phone).
                        </p>
                      )
                    )}
                  </div>
                )}
              </>
            ),
          },
          !one &&
            data.rooms.length > 0 && {
              id: 'room',
              icon: 'home',
              label: 'Room',
              value: roomOf ? `${roomOf.emoji} ${roomOf.name}` : null,
              panel: (
                <div className="chips">
                  <Chip on={!room} onClick={() => pickRoom(null)}>
                    None
                  </Chip>
                  {data.rooms.map((r) => (
                    <Chip key={r.id} on={room === r.id} onClick={() => pickRoom(r.id)}>
                      {r.emoji} {r.name}
                    </Chip>
                  ))}
                </div>
              ),
            },
          !one &&
            !(repeat && habit) && {
              id: 'steps',
              icon: 'list',
              label: 'Steps',
              value: steps.length ? `${steps.length} ${steps.length === 1 ? 'step' : 'steps'}` : null,
              panel: (
                <>
                  <StepsEditor steps={steps} onChange={setSteps} />
                  {steps.length > 0 && <p className={css.hint}>Checking off the last step completes the task.</p>}
                </>
              ),
            },
          !one && {
            id: 'notes',
            icon: 'edit',
            label: 'Note',
            value: notes.trim() || null,
            panel: (
              <textarea
                className={css.notes}
                rows={3}
                maxLength={2000}
                placeholder="Anything to remember about it"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            ),
          },
          // On or off in place: the pill's tick shows it's on
          !one && {
            id: 'must',
            icon: 'bolt',
            label: 'Must do',
            on: must,
            onToggle: () => setMust(!must),
          },
          !one && {
            id: 'calendar',
            icon: 'tack',
            label: 'On calendar',
            on: onCalendar,
            onToggle: () => setOnCalendar(!onCalendar),
          },
          !one &&
            !!repeat && {
              id: 'habit',
              icon: 'flame',
              label: 'Habit',
              on: habit,
              onToggle: () => setHabit(!habit),
            },
        ]}
      />
      <div className="sheet-actions">
        {task && (
          <button className={'btn btn--ghost ' + css.delete} onClick={remove}>
            {one ? 'Skip this one' : 'Delete'}
          </button>
        )}
        {one && oneChange && (
          <button
            className="btn btn--ghost"
            onClick={() => {
              closeSheet();
              setTaskChange(task!.id, occ!, null);
            }}
          >
            Back to usual
          </button>
        )}
        <button className="btn btn--ghost" onClick={closeSheet}>
          Cancel
        </button>
        <button className="btn btn--solid" onClick={save}>
          {task ? 'Save' : 'Add task'}
        </button>
      </div>
    </div>
  );
}
