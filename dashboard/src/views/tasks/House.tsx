// The House screen (Tasks → 🏠): how each room is doing, from its chores (tasks given that room,
// src/data/chores.ts). Rooms with chores due come first as cards ("Needs attention"), with their most worn
// chores; the rest are listed under "Looking good". No alarm colours: each chore has a ring that fills
// as it wears (full when it's due, however long ago that was), and the order says what's most needed. Tapping a room opens its checklist, most needed first,
// where any chore can be checked off, even before it's due. The first time, it offers starter rooms.
import { useState, type CSSProperties } from 'react';
import type { Data, Room, Task } from '../../data/types';
import { useData } from '../../data/store';
import { byWear, ROOM_WORDS, roomStates, type ChoreState, type RoomState, type Wear } from '../../data/chores';
import { changesByTask, doneByTask } from '../../data/tasks';
import { addRooms, deleteRoom, editRoom, restoreRoom, setTaskDone } from '../../data/taskListActions';
import { person } from '../../data/select';
import { dayDiff, dayOf } from '../../lib/repeat';
import { now as clockNow } from '../../lib/clock';
import { closeSheet, openSheet, toast } from '../../app/ui';
import { Chip } from '../../ui/Chip';
import { EmojiTitle } from '../../ui/EmojiTitle';
import { Icon } from '../../ui/Icon';
import { SheetHeader } from '../../ui/headers';
import { Avatar } from '../../ui/people';
import { tappable } from '../../ui/tappable';
import { openTaskSheet } from './TaskSheet';
import css from './House.module.css';

type HouseData = Pick<Data, 'rooms' | 'tasks' | 'taskDone' | 'taskChanges' | 'people' | 'family'>;

/** Rooms offered the first time (the first five start ticked) */
const STARTERS: [string, string][] = [
  ['🍳', 'Kitchen'],
  ['🛋️', 'Living room'],
  ['🛁', 'Bathroom'],
  ['🛏️', 'Bedroom'],
  ['🧺', 'Laundry'],
  ['🌳', 'Outside'],
  ['🐾', 'Pets'],
];

/** What a chore's wear says in its room's checklist */
const CHORE_WORDS: Record<Wear, string> = { clean: 'Clean', building: 'Building up', due: 'Due' };

/** How full a chore's ring is (CSS --p, 0–1): full once it's ready, never more */
const fill = (c: ChoreState) => ({ '--p': Math.min(1, c.progress) }) as CSSProperties;

export function House({ data, today }: { data: HouseData; today: string }) {
  if (!data.rooms.length) return <Starters />;
  const states = byWear(
    roomStates(data.rooms, data.tasks, doneByTask(data.taskDone), changesByTask(data.taskChanges), today),
  );
  const attention = states.filter((s) => s.wear !== 'clean');
  const good = states.filter((s) => s.wear === 'clean');
  return (
    <div className={css.house} data-scroll-top>
      {attention.length > 0 && (
        <>
          <div className={css.section}>Needs attention</div>
          <div className={css.cards}>
            {attention.map((s) => (
              <RoomCard key={s.room.id} s={s} data={data} />
            ))}
          </div>
        </>
      )}
      {good.length > 0 && (
        <>
          <div className={css.section}>{attention.length ? 'Looking good' : 'Everything’s looking good'}</div>
          <div className={css.good + ' surface'}>
            {good.map((s) => (
              <button key={s.room.id} className={css.goodRow} onClick={() => openRoomSheet(s.room.id)}>
                <Icon name="check" size={22} className={css.tick} />
                <span className={css.goodName}>
                  {s.room.emoji} {s.room.name}
                </span>
                <span className={css.goodState}>{s.chores.length ? 'Clean' : 'No chores yet'}</span>
              </button>
            ))}
          </div>
        </>
      )}
      <button className={'btn btn--ghost ' + css.addRoom} onClick={() => openRoomForm()}>
        <Icon name="plus" size={20} /> Add a room
      </button>
    </div>
  );
}

/** A room that needs attention: its state, and its chores that need doing */
function RoomCard({ s, data }: { s: RoomState; data: HouseData }) {
  const worn = s.chores.filter((c) => c.wear !== 'clean');
  return (
    <div className={css.card + ' surface'} role="button" tabIndex={0} {...tappable(() => openRoomSheet(s.room.id))}>
      <div className={css.cardHead}>
        <span className={css.emoji}>{s.room.emoji || '🏠'}</span>
        <b>{s.room.name}</b>
        <span className={css.pill + ' ' + css[s.wear]}>{ROOM_WORDS[s.wear]}</span>
      </div>
      <ul className={css.cardChores}>
        {worn.slice(0, 3).map((c) => (
          <li key={c.task.id}>
            <i className={css.ring} style={fill(c)} />
            <span className={css.cardChore}>{c.task.title}</span>
            {c.task.who !== 'any' && <Avatar p={person(data, c.task.who)} size={22} />}
          </li>
        ))}
        {worn.length > 3 && <li className={css.more}>{worn.length - 3} more</li>}
      </ul>
    </div>
  );
}

/** "Done today", "Done 3 days ago", "Never done" */
function lastDone(c: ChoreState, today: string): string {
  if (!c.last) return 'Never done';
  const n = dayDiff(c.last, today);
  return n <= 0 ? 'Done today' : n === 1 ? 'Done yesterday' : `Done ${n} days ago`;
}

function openRoomSheet(id: string): void {
  openSheet(() => <RoomSheet id={id} />, { cls: 'sheet--wide' });
}

/** A room's checklist: every chore, most needed first; tap to check one off (even early) */
function RoomSheet({ id }: { id: string }) {
  const data = useData('family', 'people', 'rooms', 'taskChanges', 'taskDone', 'tasks');
  const today = dayOf(clockNow());
  const room = data.rooms.find((r) => r.id === id);
  if (!room) return null;
  const [s] = roomStates([room], data.tasks, doneByTask(data.taskDone), changesByTask(data.taskChanges), today);
  const back = () => openRoomSheet(id);
  /** Checked off today (when it was ticked, local), whatever due day it counted for */
  const doneToday = (t: Task) =>
    data.taskDone.find((d) => d.task === t.id && dayOf(new Date(d.at)) === today)?.day ?? null;
  const check = (c: ChoreState) => {
    const t = c.task;
    const by = t.who === 'any' ? null : t.who;
    const was = doneToday(t);
    if (was) {
      setTaskDone(t.id, was, false, by);
      return;
    }
    setTaskDone(t.id, c.day, true, by);
    toast(
      <>
        Done: <b>{t.title}</b>
      </>,
      { icon: 'check', undo: () => setTaskDone(t.id, c.day, false, by) },
    );
  };
  const remove = () => {
    closeSheet();
    const gone = deleteRoom(id);
    if (gone)
      toast(
        <>
          Deleted <b>{room.name}</b>
          {gone.chores.length ? ` (its chores are now plain tasks)` : ''}
        </>,
        { icon: 'trash', undo: () => restoreRoom(gone.room, gone.at, gone.chores) },
      );
  };
  return (
    <div className={'sheet-pad ' + css.sheet}>
      <SheetHeader
        kicker={
          <span className={css.kicker}>
            <span className={css.pill + ' ' + css[s.wear]}>{ROOM_WORDS[s.wear]}</span>
            {s.chores.length} {s.chores.length === 1 ? 'chore' : 'chores'}
          </span>
        }
        title={
          <>
            {room.emoji} {room.name}
          </>
        }
      />
      {s.chores.length ? (
        <div className={css.list}>
          {s.chores.map((c) => {
            const ticked = !!doneToday(c.task);
            return (
              <div key={c.task.id} className={css.chore + (ticked ? ' ' + css.ticked : '')}>
                <button
                  className={css.check}
                  style={fill(c)}
                  aria-label={(ticked ? 'Not done: ' : 'Done: ') + c.task.title}
                  aria-pressed={ticked}
                  onClick={() => check(c)}
                >
                  {ticked && <Icon name="check" size={20} />}
                </button>
                <span className={css.choreText}>
                  <b>
                    {c.task.emoji && <span className={css.choreEmoji}>{c.task.emoji}</span>}
                    {c.task.title}
                  </b>
                  <small>
                    {!ticked && <span className={c.wear === 'due' ? css.ready : ''}>{CHORE_WORDS[c.wear]}</span>}
                    {!ticked && ' · '}
                    {lastDone(c, today)}
                  </small>
                </span>
                {c.task.who !== 'any' && <Avatar p={person(data, c.task.who)} size={30} />}
                <button
                  className={'icon-btn ' + css.edit}
                  aria-label={'Edit ' + c.task.title}
                  onClick={() => openTaskSheet(c.task, undefined, back)}
                >
                  <Icon name="edit" size={20} />
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className={css.none}>No chores here yet. Add one, or give a task this room.</p>
      )}
      <div className="sheet-actions">
        <button className={'btn btn--ghost ' + css.delete} onClick={remove}>
          Delete room
        </button>
        <button className="btn btn--ghost" onClick={() => openRoomForm(room)}>
          Rename
        </button>
        <button
          className="btn btn--solid"
          onClick={() => openTaskSheet(undefined, { room: id, slot: 'anytime' }, back)}
        >
          <Icon name="plus" size={20} /> Add chore
        </button>
      </div>
    </div>
  );
}

/** Add a room, or rename one (its emoji too) */
function openRoomForm(room?: Room): void {
  openSheet(() => <RoomForm room={room} />, {
    compact: true,
    onClose: room ? () => openRoomSheet(room.id) : undefined,
  });
}

function RoomForm({ room }: { room?: Room }) {
  const [name, setName] = useState(room?.name ?? '');
  const [emoji, setEmoji] = useState(room?.emoji ?? '');
  const save = () => {
    const n = name.trim();
    if (!n) return;
    closeSheet();
    if (room) editRoom(room.id, { name: n, emoji });
    else addRooms([{ name: n, emoji }]);
  };
  return (
    <div className="sheet-pad">
      <div className="label">{room ? 'Rename room' : 'New room'}</div>
      <EmojiTitle
        emoji={emoji}
        onEmoji={setEmoji}
        clearable
        title={name}
        onTitle={setName}
        placeholder="Kitchen, garage, front yard…"
        autoFocus
      />
      <div className="sheet-actions">
        <button className="btn btn--ghost" onClick={closeSheet}>
          Cancel
        </button>
        <button className="btn btn--solid" disabled={!name.trim()} onClick={save}>
          {room ? 'Save' : 'Add room'}
        </button>
      </div>
    </div>
  );
}

/** No rooms yet: pick some to start with */
function Starters() {
  const [picked, setPicked] = useState(() => STARTERS.slice(0, 5).map(([, n]) => n));
  const toggle = (n: string) => setPicked((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n]));
  return (
    <div className={css.starters + ' surface'}>
      <h2 className="serif">Chores by room</h2>
      <p>
        Give chores a room and this shows how each room is doing: clean, building up, or needing a clean, from when its
        chores were last done. Pick some rooms to start with (you can change them later).
      </p>
      <div className="chips">
        {STARTERS.map(([e, n]) => (
          <Chip key={n} on={picked.includes(n)} onClick={() => toggle(n)}>
            {e} {n}
          </Chip>
        ))}
      </div>
      <div className={css.startActions}>
        <button className="btn btn--ghost" onClick={() => openRoomForm()}>
          Something else…
        </button>
        <button
          className="btn btn--solid"
          disabled={!picked.length}
          onClick={() =>
            addRooms(STARTERS.filter(([, n]) => picked.includes(n)).map(([emoji, name]) => ({ name, emoji })))
          }
        >
          Add {picked.length} {picked.length === 1 ? 'room' : 'rooms'}
        </button>
      </div>
    </div>
  );
}
