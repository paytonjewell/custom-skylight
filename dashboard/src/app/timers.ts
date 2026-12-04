// Timers (search "Timer", Add New, or Cook mode's steps), kept on this device: saved, so a reload or an
// app update keeps them running, and each rings here when it runs out. Ringing chimes every few
// seconds, wakes the frame from the photos or the sleep screen, and stops after RING_MS; the "done"
// notice (TimerAlarm) stays until it's stopped.
import { chime, unlockAudio } from '../lib/chime';
import { createStore, store, stored, useStore } from '../lib/store';
import { labelTaken, nextLabel, parseTimers, type Timer } from '../lib/timers';
import { newId } from '../data/store';
import { resetIdle, setMode, ui } from './ui';

const RING_MS = 2 * 60_000;
const CHIME_EVERY = 3000;

const timers = createStore<Timer[]>(parseTimers(stored('timers', '[]')));
timers.subscribe(() => store('timers', JSON.stringify(timers.get())));

/** The time, moved on each second while any timer is set (what the countdowns re-render with) */
const clock = createStore(Date.now());

export const useTimers = (): Timer[] => useStore(timers, (s) => s);
export const useTimerClock = (): number => useStore(clock, (s) => s);

const patch = (id: string, change: (t: Timer) => Timer) =>
  timers.set((list) => list.map((t) => (t.id === id ? change(t) : t)));

/**
 * Start a timer. No label: "Timer", "Timer 2"… Returns its label, or null if another timer has that
 * name already.
 */
export function startTimer(label: string, secs: number): string | null {
  const list = timers.get();
  const name = label.trim() || nextLabel(list);
  if (labelTaken(list, name) || !(secs > 0)) return null;
  const ms = secs * 1000;
  timers.set([...list, { id: newId(), label: name, secs, end: Date.now() + ms, left: ms, done: null }]);
  clock.set(Date.now());
  return name;
}

export function pauseTimer(id: string): void {
  patch(id, (t) => (t.end == null || t.done != null ? t : { ...t, end: null, left: Math.max(0, t.end - Date.now()) }));
}

export function resumeTimer(id: string): void {
  patch(id, (t) => (t.end != null || t.done != null ? t : { ...t, end: Date.now() + t.left }));
}

/** A minute more: on one that's running or paused, or one that's ringing (which then counts down again) */
export function addMinute(id: string): void {
  patch(id, (t) =>
    t.done != null
      ? { ...t, done: null, end: Date.now() + 60_000 }
      : t.end != null
        ? { ...t, end: t.end + 60_000 }
        : { ...t, left: t.left + 60_000 },
  );
}

/** Stop and remove a timer (cancel one, or silence one that's done); returns it, for Undo */
export function removeTimer(id: string): Timer | undefined {
  const t = timers.get().find((x) => x.id === id);
  timers.set((list) => list.filter((x) => x.id !== id));
  return t;
}

/** Put back a removed timer (Undo), unless its name has been taken since */
export function restoreTimer(t: Timer): void {
  timers.set((list) => (labelTaken(list, t.label) ? list : [...list, t]));
}

let lastChime = 0;

function tick(): void {
  if (!timers.get().length) return;
  const now = Date.now();
  // Ran out (while this page was closed too: it counts as done when it ran out)
  const ranOut = (t: Timer) => t.done == null && t.end != null && t.end <= now;
  if (timers.get().some(ranOut)) timers.set((list) => list.map((t) => (ranOut(t) ? { ...t, done: t.end } : t)));
  if (Math.floor(now / 1000) !== Math.floor(clock.get() / 1000)) clock.set(now);

  if (!timers.get().some((t) => t.done != null && now - t.done < RING_MS)) return;
  // Ringing: the dashboard stays up (or wakes) to show it
  if (ui.get().mode !== 'day') setMode('day');
  else resetIdle();
  if (now - lastChime >= CHIME_EVERY) {
    lastChime = now;
    chime();
  }
}

export function startTimers(): void {
  unlockAudio();
  tick();
  setInterval(tick, 250);
}
