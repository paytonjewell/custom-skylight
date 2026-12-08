// Add or edit a task: what, who, which room it's a chore in, how often (and until when), when in the
// day, whether it's a habit, its steps, and notes. The common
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
import { dayOf, describeRepeat, nthOccurrence, shiftDay } from '../../lib/repeat';
import { now as clockNow } from '../../lib/clock';
import { fmtDate, fmtDateShort } from '../../lib/days';
import { peopleWithPhones, usePush } from '../../data/push';
import { closeSheet, dismissSheet, go, openSheet, toast } from '../../app/ui';
import { openList } from '../lists/Lists';
import { PersonPicker } from '../../ui/PersonPicker';
import { EmojiTitle } from '../../ui/EmojiTitle';
import { RepeatPicker } from './RepeatPicker';
import { canCountFromDone, fromDone, toControls, toRepeat } from './repeatControls';
import { RepeatEnds, type EndKind } from './RepeatEnds';
import { StepsEditor } from './StepsEditor';
import css from './TaskSheet.module.css';
import { phonePeople } from '../../data/select';
import { taskPickerPeople } from './settings';

/** A reminder's time when it's first turned on, by part of the day */
const REMIND_AT: Record<Slot, string> = { morning: '08:00', afternoon: '13:00', evening: '18:00', anytime: '09:00' };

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
  const [often, setOften] = useState(() => {
    const c = toControls(task?.repeat ?? null, today);
    return !task && defaults?.room ? { ...c, basis: 'done' as const } : c;
  });
  const [ends, setEnds] = useState<EndKind>(task?.repeat?.until ? 'until' : 'never');
  const [endCount, setEndCount] = useState(10);
  const [until, setUntil] = useState(task?.repeat?.until ?? shiftDay(today, 30));
  const [notes, setNotes] = useState(task?.notes ?? '');
  const [room, setRoom] = useState<string | null>(task?.room ?? defaults?.room ?? null);
  const [steps, setSteps] = useState<Step[]>(task?.steps ?? []);
  /** A chore wears out from when it was last done, so giving a task a room counts its repeat from then */
  const pickRoom = (id: string | null) => {
    if (id && !room && canCountFromDone(often)) setOften({ ...often, basis: 'done' });
    setRoom(id);
  };
  const [slot, setSlot] = useState<Slot>(task?.slot ?? defaults?.slot ?? 'anytime');
  const [habit, setHabit] = useState(task?.habit ?? defaults?.habit ?? false);
  const [emoji, setEmoji] = useState(task?.emoji ?? defaults?.emoji ?? '');
  const [onCalendar, setOnCalendar] = useState(task?.onCalendar ?? defaults?.onCalendar ?? false);
  const [remind, setRemind] = useState<string | null>(task?.remind ?? null);
  const [notify, setNotify] = useState<string[]>(task?.notify ?? []);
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

  const rule = toRepeat(often, today);
  /** A number of times only for repeats that follow the calendar */
  const canCount = !!rule && !fromDone(often) && rule.kind !== 'perWeek';
  /** Counting from today, or from its start if that's later */
  const from = rule && rule.start > today ? rule.start : today;
  /** The last day it's due, from the Ends choice (null: it goes on) */
  const endDay = (): string | null => {
    if (!rule || ends === 'never') return null;
    if (ends === 'count') return canCount ? nthOccurrence(rule, from, endCount) : null;
    // Days compare as text ('YYYY-MM-DD'); not before it starts
    return [until, rule.start].sort()[1];
  };
  const lastDay = endDay();
  const repeat = rule && lastDay ? { ...rule, until: lastDay } : rule;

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

      <div className="label">Who</div>
      <PersonPicker
        {...taskPickerPeople(data)}
        everyone={data.family}
        everyoneLabel="Anyone"
        selected={[W === 'any' ? 'family' : W]}
        onPick={(id) => setW(id === 'family' ? 'any' : id)}
      />

      {one && occ && (
        <>
          <div className="label">Day</div>
          <div className="chips">
            <Chip on={oneDay === occ} onClick={() => setOneDay(occ)}>
              {fmtDateShort(occ)}
            </Chip>
            <DateChip on={oneDay !== occ} value={oneDay} onChange={(v) => v && setOneDay(v)}>
              {oneDay !== occ ? 'Moved to ' + fmtDateShort(oneDay) : 'Move to another day'}
            </DateChip>
          </div>
        </>
      )}

      {!one && data.rooms.length > 0 && (
        <>
          <div className="label">Room</div>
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
        </>
      )}

      {!one && <RepeatPicker value={often} onChange={setOften} />}
      {/* A one-off's due day */}
      {!one && !repeat && (
        <div className="sheet-panel">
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
        </div>
      )}
      {!one && repeat && (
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
      {!one && repeat && <p className={css.summary}>{describeRepeat(repeat)}</p>}

      <div className="label">When</div>
      <div className="chips">
        {SLOTS.map(([id, label]) => (
          <Chip key={id} on={S === id} onClick={() => setS(id)}>
            {label}
          </Chip>
        ))}
      </div>

      <label className={css.toggle}>
        <input type="checkbox" checked={!!R} onChange={(e) => (e.target.checked ? turnOnRemind() : setR(null))} />
        <span>
          <b>Remind on phones</b>
          <small>{R ? 'A notification when it’s due, unless it’s done' : 'Send a notification when it’s due'}</small>
        </span>
      </label>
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
                {noPhone.length === 1 ? 'hasn’t' : 'haven’t'} turned on reminders on a phone yet (Tasks → settings).
              </p>
            )
          )}
        </div>
      )}

      {!one && (
        <label className={css.toggle}>
          <input type="checkbox" checked={onCalendar} onChange={(e) => setOnCalendar(e.target.checked)} />
          <span>
            <b>Show on calendar</b>
            <small>On each day it’s due, where it can be checked off (not added to Google)</small>
          </span>
        </label>
      )}

      {!one && repeat && (
        <label className={css.toggle}>
          <input type="checkbox" checked={habit} onChange={(e) => setHabit(e.target.checked)} />
          <span>
            <b>Track as a habit</b>
            <small>Keep a streak, and show it in the habits panel</small>
          </span>
        </label>
      )}

      {!one && !(repeat && habit) && (
        <>
          <div className="label">Steps</div>
          <StepsEditor steps={steps} onChange={setSteps} />
          {steps.length > 0 && <p className={css.hint}>Checking off the last step completes the task.</p>}
        </>
      )}

      {!one && (
        <>
          <div className="label">Notes</div>
          <textarea
            className={css.notes}
            rows={2}
            maxLength={2000}
            placeholder="Optional"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </>
      )}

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
