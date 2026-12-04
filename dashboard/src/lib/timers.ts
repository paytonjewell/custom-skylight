// Timers as data: what one is, what's left on it, and their names. Pure functions (src/app/timers.ts
// keeps them and makes them ring).

export interface Timer {
  id: string;
  /** Unique among the timers, ignoring case ("Pizza", "Timer 2") */
  label: string;
  /** How long it was set for, in seconds */
  secs: number;
  /** Running: when it ends (ms since 1970). Paused: null */
  end: number | null;
  /** Paused: milliseconds left */
  left: number;
  /** It ran out: when (it rings until stopped, for a while) */
  done: number | null;
}

/** The quick choices, in seconds */
export const PRESETS = [5 * 60, 10 * 60, 15 * 60, 30 * 60, 60 * 60];

export const msLeft = (t: Timer, now: number): number =>
  t.done != null ? 0 : t.end != null ? Math.max(0, t.end - now) : t.left;

/** How much of it is left, 0–1 */
export const fractionLeft = (t: Timer, now: number): number => Math.min(1, msLeft(t, now) / (t.secs * 1000));

const key = (label: string) => label.trim().toLowerCase();
export const labelTaken = (timers: Timer[], label: string): boolean => timers.some((t) => key(t.label) === key(label));

/** A name for a timer that wasn't given one: "Timer", then "Timer 2", "Timer 3"… */
export function nextLabel(timers: Timer[]): string {
  if (!labelTaken(timers, 'Timer')) return 'Timer';
  let n = 2;
  while (labelTaken(timers, `Timer ${n}`)) n++;
  return `Timer ${n}`;
}

/** Time left as a clock: "4:05", "1:00:00" (rounded up, so it shows 0:00 only when it's done) */
export function clockText(ms: number): string {
  const all = Math.ceil(ms / 1000);
  const h = Math.floor(all / 3600);
  const m = Math.floor((all % 3600) / 60);
  const s = String(all % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** "45 sec", "5 min", "1 min 35 sec", "1 hr", "1 hr 30 min" (seconds only under an hour) */
export function lengthText(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h) return m ? `${h} hr ${m} min` : `${h} hr`;
  return [m && `${m} min`, s && `${s} sec`].filter(Boolean).join(' ');
}

/** The one to show first: a ringing one, else the running one ending soonest, else the first paused */
export function soonest(timers: Timer[], now: number): Timer | undefined {
  const rank = (t: Timer) => (t.done != null ? -1 : t.end != null ? msLeft(t, now) : Infinity);
  return timers.reduce<Timer | undefined>((best, t) => (!best || rank(t) < rank(best) ? t : best), undefined);
}

/** Timers saved on this device, or none if what's saved doesn't look right */
export function parseTimers(raw: string): Timer[] {
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
    return list.filter(
      (t): t is Timer =>
        !!t &&
        typeof t.id === 'string' &&
        typeof t.label === 'string' &&
        num(t.secs) &&
        t.secs > 0 &&
        (t.end === null || num(t.end)) &&
        num(t.left) &&
        (t.done === null || num(t.done)),
    );
  } catch {
    return [];
  }
}
