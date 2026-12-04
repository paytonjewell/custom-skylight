// Timers on screen: the sheet to set them and see them (pause, a minute more, cancel), the countdown in
// the rail (frame) or floating above the tab bar (phone), and the notice when one is done.
import { useState } from 'react';
import {
  addMinute,
  pauseTimer,
  removeTimer,
  restoreTimer,
  resumeTimer,
  startTimer,
  useTimerClock,
  useTimers,
} from '../../app/timers';
import { closeSheet, openSheet, toast } from '../../app/ui';
import {
  PRESETS,
  clockText,
  fractionLeft,
  labelTaken,
  lengthText,
  msLeft,
  soonest,
  type Timer,
} from '../../lib/timers';
import { Chip } from '../../ui/Chip';
import { SheetHeader } from '../../ui/headers';
import { Icon } from '../../ui/Icon';
import css from './Timers.module.css';

/** The Timers sheet; `label`: a name to start with (what was typed in search) */
export function openTimers(label = ''): void {
  openSheet(() => <TimersSheet label={label} />, { compact: true });
}

function cancel(t: Timer): void {
  const gone = removeTimer(t.id);
  if (gone)
    toast(
      <>
        Cancelled <b>{gone.label}</b>
      </>,
      { icon: 'timer', undo: () => restoreTimer(gone) },
    );
}

/** What's left, as a pie that empties clockwise */
function Pie({ frac, size }: { frac: number; size: number }) {
  const m = size / 2;
  const r = size / 4;
  const c = 2 * Math.PI * r;
  return (
    <svg className={css.pie} width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={m} cy={m} r={m - 1} className={css.pieBg} />
      {frac > 0 && (
        <circle
          cx={m}
          cy={m}
          r={r}
          className={css.pieFg}
          strokeWidth={r * 2}
          strokeDasharray={`${c * frac} ${c}`}
          transform={`rotate(-90 ${m} ${m})`}
        />
      )}
    </svg>
  );
}

function TimersSheet({ label: first }: { label: string }) {
  const list = useTimers();
  const now = useTimerClock();
  const [label, setLabel] = useState(first);
  const [mins, setMins] = useState('');
  const [secs, setSecs] = useState('');
  const taken = label.trim() !== '' && labelTaken(list, label);
  const custom = (Number(mins) || 0) * 60 + (Number(secs) || 0);

  const start = (s: number) => {
    if (!startTimer(label, s)) return;
    setLabel('');
    setMins('');
    setSecs('');
  };

  return (
    <div className="sheet-pad">
      <SheetHeader kicker="Timers" title={list.length ? 'Your timers' : 'Set a timer'} />
      {list.length > 0 && (
        <div className={css.list}>
          {list.map((t) => (
            <div key={t.id} className={css.row + (t.end == null && t.done == null ? ' ' + css.isPaused : '')}>
              <Pie frac={fractionLeft(t, now)} size={44} />
              <div className={css.rowText}>
                <b>{t.label}</b>
                <small>
                  {t.done != null ? 'Done' : t.end == null ? 'Paused' : 'Running'} · {lengthText(t.secs)}
                </small>
              </div>
              <span className={css.left + ' num'}>{t.done != null ? '0:00' : clockText(msLeft(t, now))}</span>
              {t.done == null && (
                <button
                  className="icon-btn"
                  aria-label={(t.end == null ? 'Resume ' : 'Pause ') + t.label}
                  onClick={() => (t.end == null ? resumeTimer(t.id) : pauseTimer(t.id))}
                >
                  <Icon name={t.end == null ? 'play' : 'pause'} size={22} />
                </button>
              )}
              <button className="icon-btn" aria-label={'Cancel ' + t.label} onClick={() => cancel(t)}>
                <Icon name="x" size={22} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="label">New timer</div>
      <input
        className={css.name + (taken ? ' ' + css.invalid : '')}
        placeholder="Name (optional), then pick a time"
        value={label}
        enterKeyHint="done"
        aria-label="Timer name"
        onChange={(e) => setLabel(e.target.value)}
      />
      {taken && <p className={css.error}>There’s already a timer called “{label.trim()}”.</p>}
      <div className={'chips ' + css.presets}>
        {PRESETS.map((s) => (
          <Chip key={s} on={false} disabled={taken} onClick={() => start(s)}>
            {s === 3600 ? '1 hour' : lengthText(s)}
          </Chip>
        ))}
      </div>
      <div className={css.custom}>
        <label>
          <input
            inputMode="numeric"
            placeholder="0"
            value={mins}
            aria-label="Minutes"
            onChange={(e) => setMins(e.target.value.replace(/\D/g, '').slice(0, 3))}
          />
          <small>min</small>
        </label>
        <label>
          <input
            inputMode="numeric"
            placeholder="0"
            value={secs}
            aria-label="Seconds"
            onChange={(e) => setSecs(e.target.value.replace(/\D/g, '').slice(0, 2))}
          />
          <small>sec</small>
        </label>
        <button className="btn btn--solid" disabled={taken || custom <= 0} onClick={() => start(custom)}>
          <Icon name="timer" size={20} /> Start
        </button>
      </div>

      <div className="sheet-actions">
        <button className="btn btn--ghost" onClick={closeSheet}>
          Done
        </button>
      </div>
    </div>
  );
}

/** The timer ending next, always in view: in the rail on the frame, floating above the tab bar on a phone */
export function TimerIndicator({ rail }: { rail?: boolean }) {
  const list = useTimers();
  const now = useTimerClock();
  const t = soonest(list, now);
  if (!t) return null;
  const done = t.done != null;
  const text = done ? 'Done' : clockText(msLeft(t, now));
  return (
    <button
      className={
        (rail ? css.rail : css.pill) +
        (done ? ' ' + css.isDone : '') +
        (t.end == null && !done ? ' ' + css.isPaused : '')
      }
      aria-label={`Timers: ${t.label}, ${done ? 'done' : text + ' left'}`}
      onClick={() => openTimers()}
    >
      <Pie frac={fractionLeft(t, now)} size={rail ? 30 : 24} />
      {!rail && <span className={css.pillLabel}>{t.label}</span>}
      <b className="num">{text}</b>
      {list.length > 1 && <i className={css.count}>{list.length}</i>}
    </button>
  );
}

/** Over everything when a timer is done: its name, with a minute more or Stop */
export function TimerAlarm() {
  const done = useTimers().filter((t) => t.done != null);
  if (!done.length) return null;
  return (
    <div className={css.alarmLayer}>
      <div className={css.alarm} role="alertdialog" aria-label="Timer done">
        {done.map((t) => (
          <div key={t.id} className={css.alarmRow}>
            <span className={css.alarmIcon}>
              <Icon name="timer" size={30} />
            </span>
            <div className={css.alarmText}>
              <b className="serif">{t.label}</b>
              <small>Time’s up · {lengthText(t.secs)}</small>
            </div>
            <button className="btn btn--ghost" onClick={() => addMinute(t.id)}>
              +1 min
            </button>
            <button className="btn btn--solid" onClick={() => removeTimer(t.id)}>
              Stop
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
