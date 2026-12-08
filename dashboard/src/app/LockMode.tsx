// Locked modes (lock.ts), full screen with no way to the dashboard underneath:
// - Leo mode: the photos, to swipe back and forth
// - Pet sitter mode: one thank-you picture, up all day. It drifts slowly (a few dozen pixels over
//   minutes, too slow to notice) so no pixel holds the same bright edge for hours: the gold lettering
//   is what would otherwise leave a ghost. It also still sleeps at night like everything else.
// To get out, hold one finger still on the top-left corner for three seconds (or, with a keyboard,
// press Escape: the frame has none, but adb can send one), then enter the PIN (checked by the Worker, POST
// /api/pin). The frame still sleeps at night (Sleep sits above this) and wakes back into the lock.
import { useEffect, useRef, useState, type TouchEvent } from 'react';
import { api } from '../data/api';
import { Icon } from '../ui/Icon';
import { Slideshow, useSwipeNav, type SlideshowHandle } from '../views/Slideshow';
import petSitter from '../assets/pet-sitter.jpg';
import { type LockKind, setLock, useLock } from './lock';
import { setMode, useUI } from './ui';
import css from './LockMode.module.css';

// Not two fingers: the Apolosign's own system menu takes a two-finger hold before the page sees it
const HOLD_MS = 3000;
/** How far from the top-left corner (CSS px) the hold has to start */
const CORNER_PX = 140;
/** Moving more than this (a swipe) cancels the hold */
const SLOP_PX = 16;
/** A PIN pad left alone (opened by small hands) goes away again */
const PAD_TIMEOUT_MS = 30000;

const NAMES: Record<LockKind, string> = { leo: 'Leo mode', pets: 'Pet sitter mode' };

export function LockMode() {
  const kind = useLock();
  const on = kind !== null;
  const asleep = useUI((s) => s.mode === 'sleep');
  const show = useRef<SlideshowHandle>(null);
  // Swipes flip through the photos; taps do nothing
  const swipe = useSwipeNav(show, () => {});
  const [asking, setAsking] = useState(false);
  const hold = useCornerHold(() => setAsking(true));
  // With a keyboard (a computer while testing), Escape asks for the PIN too
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAsking(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [on]);
  const [hint, setHint] = useState(true);
  // How to get out, shown for a few seconds each time it starts
  useEffect(() => {
    if (!on) return;
    setHint(true);
    const t = setTimeout(() => setHint(false), 5000);
    return () => clearTimeout(t);
  }, [on]);
  if (!on) return null;
  return (
    <div className={css.lock}>
      {kind === 'leo' ? (
        <div className={css.photos} {...swipe} {...hold}>
          <Slideshow ref={show} interval={10000} active={!asleep} />
        </div>
      ) : (
        <div className={css.photos} {...hold}>
          <img className={css.drift + (asleep ? ' ' + css.paused : '')} src={petSitter} alt="" draggable={false} />
        </div>
      )}
      {hint && !asking && (
        // Pet sitter mode's picture has its lettering along the bottom, so its hint goes at the top
        <div className={css.hint + (kind === 'pets' ? ' ' + css.hintTop : '')}>
          Hold a finger on the top-left corner to unlock
        </div>
      )}
      {asking && (
        <PinPad
          name={NAMES[kind]}
          onUnlock={() => {
            setAsking(false);
            setLock(null);
            setMode('day');
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </div>
  );
}

/** One finger held still near the top-left corner for HOLD_MS; a second finger or a swipe starts over */
function useCornerHold(onHold: () => void) {
  const timer = useRef(0);
  const start = useRef({ x: 0, y: 0 });
  const clear = () => {
    clearTimeout(timer.current);
    timer.current = 0;
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return {
    onTouchStart: (e: TouchEvent) => {
      clear();
      const t = e.touches[0];
      if (e.touches.length !== 1 || t.clientX > CORNER_PX || t.clientY > CORNER_PX) return;
      start.current = { x: t.clientX, y: t.clientY };
      timer.current = window.setTimeout(onHold, HOLD_MS);
    },
    onTouchMove: (e: TouchEvent) => {
      if (!timer.current) return;
      const t = e.touches[0];
      if (Math.hypot(t.clientX - start.current.x, t.clientY - start.current.y) > SLOP_PX) clear();
    },
    onTouchEnd: clear,
    onTouchCancel: clear,
  };
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

function PinPad({ name, onUnlock, onCancel }: { name: string; onUnlock: () => void; onCancel: () => void }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Left alone, it closes
  // biome-ignore lint/correctness/useExhaustiveDependencies: each key press (pin) starts the wait over
  useEffect(() => {
    const t = setTimeout(onCancel, PAD_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [pin, onCancel]);
  const press = (k: string) => {
    setError('');
    setPin((p) => (p.length < 12 ? p + k : p));
  };
  const submit = () => {
    if (!pin || busy) return;
    setBusy(true);
    api.checkPin(pin).then(onUnlock, (e: Error) => {
      setError(e.message);
      setPin('');
      setBusy(false);
    });
  };
  // Typing works too: digits, Backspace, Enter (and Escape closes the pad)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') setPin((p) => p.slice(0, -1));
      else if (e.key === 'Enter') submit();
      else if (e.key === 'Escape') {
        // Not also reopened by the lock's own Escape
        e.stopImmediatePropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });
  return (
    <div className={css.scrim}>
      <div className={css.pad} role="dialog" aria-label={`Enter the PIN to leave ${name}`}>
        <div className={css.title}>Leave {name}</div>
        <div className={css.dots} aria-live="polite">
          {error ? (
            <span className={css.error}>{error}</span>
          ) : pin ? (
            <span className={css.dotRow}>{'●'.repeat(pin.length)}</span>
          ) : (
            <span className={css.prompt}>Enter the PIN</span>
          )}
        </div>
        <div className={css.keys}>
          {KEYS.map((k) => (
            <button key={k} className={css.key} onClick={() => press(k)}>
              {k}
            </button>
          ))}
          <button className={css.key + ' ' + css.keySmall} onClick={onCancel}>
            Cancel
          </button>
          <button className={css.key} onClick={() => press('0')}>
            0
          </button>
          <button className={css.key} aria-label="Delete" onClick={() => setPin((p) => p.slice(0, -1))}>
            <Icon name="backspace" size={26} />
          </button>
        </div>
        <button className={'btn btn--solid ' + css.unlock} disabled={!pin || busy} onClick={submit}>
          {busy ? 'Checking…' : 'Unlock'}
        </button>
      </div>
    </div>
  );
}
