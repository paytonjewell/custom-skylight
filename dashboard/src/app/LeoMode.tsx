// Leo mode (leo.ts): the photos, full screen, to swipe back and forth; nothing else on screen and no
// way to the dashboard underneath. To get out, hold two fingers on the screen for two seconds (or, with
// a keyboard, press Escape: the frame has none), then enter the PIN (checked by the Worker, POST /api/pin). The frame still sleeps at night (Sleep sits
// above this) and wakes back into Leo mode.
import { useEffect, useRef, useState, type TouchEvent } from 'react';
import { api } from '../data/api';
import { Icon } from '../ui/Icon';
import { Slideshow, useSwipeNav, type SlideshowHandle } from '../views/Slideshow';
import { setLeo, useLeo } from './leo';
import { setMode, useUI } from './ui';
import css from './LeoMode.module.css';

const HOLD_MS = 2000;
/** A PIN pad left alone (opened by small hands) goes away again */
const PAD_TIMEOUT_MS = 30000;

export function LeoMode() {
  const on = useLeo();
  const asleep = useUI((s) => s.mode === 'sleep');
  const show = useRef<SlideshowHandle>(null);
  // Swipes flip through the photos; taps do nothing
  const swipe = useSwipeNav(show, () => {});
  const [asking, setAsking] = useState(false);
  const hold = useTwoFingerHold(() => setAsking(true));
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
    <div className={css.leo}>
      <div className={css.photos} {...swipe} {...hold}>
        <Slideshow ref={show} interval={10000} active={!asleep} />
      </div>
      {hint && !asking && <div className={css.hint}>Hold two fingers on the screen to unlock</div>}
      {asking && (
        <PinPad
          onUnlock={() => {
            setAsking(false);
            setLeo(false);
            setMode('day');
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </div>
  );
}

/** Two fingers held still on the screen for HOLD_MS; any change in the fingers starts over */
function useTwoFingerHold(onHold: () => void) {
  const timer = useRef(0);
  const clear = () => {
    clearTimeout(timer.current);
    timer.current = 0;
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return {
    onTouchStart: (e: TouchEvent) => {
      clear();
      if (e.touches.length === 2) timer.current = window.setTimeout(onHold, HOLD_MS);
    },
    onTouchEnd: clear,
    onTouchCancel: clear,
  };
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

function PinPad({ onUnlock, onCancel }: { onUnlock: () => void; onCancel: () => void }) {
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
        // Not also reopened by Leo mode's own Escape
        e.stopImmediatePropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });
  return (
    <div className={css.scrim}>
      <div className={css.pad} role="dialog" aria-label="Enter the PIN to leave Leo mode">
        <div className={css.title}>Leave Leo mode</div>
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
