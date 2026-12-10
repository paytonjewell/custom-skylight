// Layers above the screens: pop-up sheets, toasts, the idle photo frame and the sleep screen.
import { useEffect, useLayoutEffect, useRef, type CSSProperties, type RefObject } from 'react';
import { Icon } from '../ui/Icon';
import { flicked, trackDrag, type Drag } from '../ui/drag';
import { useLeaving } from '../ui/leave';
import { useSwipeAway } from '../ui/useSwipeAway';
import { PhotoFrame } from '../views/PhotoFrame';
import { useSwipeNav, type SlideshowHandle } from '../views/Slideshow';
import { closeSheet, dismissToast, setMode, ui, useUI, type ToastSpec } from './ui';
import { useLayout } from './layout';
import css from './Overlays.module.css';

export function SheetHost() {
  const sheet = useUI((s) => s.sheet);
  const layer = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  useDragToClose(box, scrim, sheet?.id);
  const phone = useLayout() === 'phone';
  useLayoutEffect(() => (sheet ? settleFocus(box.current, phone) : undefined), [sheet, phone]);
  // A closed sheet eases out, and its backdrop fades (css/components.css)
  useLeaving(layer, sheetLeaving);
  const open = !!sheet;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSheet();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  return (
    <div ref={layer} className={'sheet-layer' + (sheet ? ' is-open' : '')}>
      {sheet && (
        <>
          {/* A backdrop: the Close button and Escape do the same by keyboard */}
          <div className="sheet-scrim" ref={scrim} aria-hidden="true" onClick={closeSheet} />
          <div
            key={sheet.id}
            ref={box}
            className={'sheet' + (sheet.cls ? ' ' + sheet.cls : '')}
            role="dialog"
            aria-modal="true"
          >
            <button className="sheet-x" aria-label="Close" onClick={closeSheet}>
              <Icon name="x" size={28} />
            </button>
            {sheet.render(closeSheet)}
          </div>
        </>
      )}
    </div>
  );
}

const sheetLeaving = (el: HTMLElement) =>
  el.classList.contains('sheet') ? 'sheet-leaving' : el.classList.contains('sheet-scrim') ? 'scrim-leaving' : null;

/**
 * Phone bottom sheets: drag down to close (from the handle, or anywhere once the sheet is scrolled to
 * its top). Let go past a threshold, or flick, and it slides away; otherwise it springs back.
 *
 * As in iOS, a short sheet (sheet--compact) taller than half the screen opens at half height (its
 * "medium detent", data-detent): dragging it up pulls it to full height. And while a full-height sheet
 * is dragged down, the screen behind it (pushed back while the sheet is open: App.module.css) comes
 * forward with it (--sheet-pull on the stage, 0 → 1).
 */
function useDragToClose(
  box: RefObject<HTMLDivElement | null>,
  scrim: RefObject<HTMLDivElement | null>,
  id: number | undefined,
) {
  const phone = useLayout() === 'phone';
  useEffect(() => {
    const el = box.current;
    const backdrop = scrim.current;
    if (!el || !backdrop || id === undefined || !phone) return;
    let track = trackDrag(0, 0, 0),
      last: Drag | null = null,
      dy = 0,
      armed = false,
      dragging = false;
    let closeTimer: ReturnType<typeof setTimeout> | undefined;
    const stage = document.getElementById('stage');
    // Pulled up from half height: the height it started at, and how far up it's gone
    let h0 = 0,
      up = false;
    const place = (d: number) => {
      el.style.transform = d ? `translateY(${d}px)` : '';
      const pull = d ? Math.min(1, d / el.offsetHeight) : 0;
      backdrop.style.opacity = d ? String(Math.max(0, 1 - pull)) : '';
      stage?.style.setProperty('--sheet-pull', String(pull));
    };
    // How tall a full-height sheet is: the layer, less the status bar and the sliver above the sheet
    const fullHeight = () => {
      const layer = el.parentElement;
      if (!layer) return innerHeight;
      const probe = document.createElement('div');
      probe.style.cssText = 'position: absolute; visibility: hidden; height: calc(var(--safe-top) + 10px)';
      layer.append(probe);
      const gap = probe.offsetHeight;
      probe.remove();
      return layer.clientHeight - gap;
    };
    let full = 0;
    const start = (e: TouchEvent) => {
      if (closeTimer !== undefined || e.touches.length !== 1) return;
      const t = e.touches[0];
      track = trackDrag(t.clientX, t.clientY, e.timeStamp);
      last = null;
      dy = 0;
      dragging = false;
      up = false;
      // The handle strip always drags; elsewhere only when there's nothing above to scroll back to
      armed = el.scrollTop <= 0 || t.clientY - el.getBoundingClientRect().top < 36;
    };
    const move = (e: TouchEvent) => {
      if (!armed) return;
      const t = e.touches[0];
      last = track.move(t.clientX, t.clientY, e.timeStamp);
      const d = last.dy;
      if (!dragging) {
        if (!last.axis) return;
        // Up is a scroll (or, at half height, pulls the sheet up); sideways belongs to whatever
        // scrolls sideways (e.g. the hourly forecast)
        up = last.axis === 'y' && d < 0 && el.dataset.detent === 'medium';
        if (!up && (last.axis !== 'y' || d <= 0)) {
          armed = false;
          return;
        }
        dragging = true;
        h0 = el.offsetHeight;
        if (up) full = fullHeight();
        el.style.transition = 'none';
        el.style.animation = 'none';
        if (!up && stage) stage.dataset.sheetDrag = '';
      }
      if (e.cancelable) e.preventDefault();
      if (up) {
        dy = Math.min(0, d);
        el.style.maxHeight = Math.min(full, h0 - dy) + 'px';
        return;
      }
      dy = Math.max(0, d);
      place(dy);
    };
    const finish = (commit: boolean) => {
      armed = false;
      if (!dragging) return;
      dragging = false;
      if (stage) delete stage.dataset.sheetDrag;
      if (up) {
        // Far enough (or flicked): on to full height; else back to half
        el.style.transition = 'max-height .32s var(--ease-glide)';
        // (CSS takes over from the inline height, gliding there: css/components.css)
        if (commit && (dy < -60 || (last && flicked(last) && last.speed < 0))) el.dataset.detent = 'large';
        el.style.maxHeight = '';
        return;
      }
      el.style.transition = 'transform .2s ease-out';
      backdrop.style.transition = 'opacity .2s';
      if (commit && (dy > 140 || (last && flicked(last, 40) && last.speed > 0))) {
        el.style.transform = 'translateY(100%)';
        backdrop.style.opacity = '0';
        // Already gone: no leaving animation once it's closed
        el.dataset.gone = backdrop.dataset.gone = '1';
        closeTimer = setTimeout(() => {
          if (ui.get().sheet?.id === id) closeSheet();
        }, 190);
      } else {
        place(0);
      }
    };
    const end = () => finish(true);
    const cancel = () => finish(false);
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', cancel);
    return () => {
      clearTimeout(closeTimer);
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', cancel);
      el.style.transform = el.style.transition = el.style.animation = el.style.maxHeight = '';
      backdrop.style.opacity = backdrop.style.transition = '';
      stage?.style.removeProperty('--sheet-pull');
      if (stage) delete stage.dataset.sheetDrag;
    };
  }, [box, scrim, id, phone]);

  // A short sheet taller than half the screen opens at half height (before it's drawn, so it never jumps)
  useLayoutEffect(() => (id !== undefined && phone ? halfHeight(box.current) : undefined), [box, id, phone]);
}

/**
 * A sheet whose field takes the focus as it opens (New task…): focusing something still below the
 * screen makes the browser scroll the app's shell to show it, which threw the phone's sheet up past
 * the top as it slid in. The shell is put back before anything is drawn; and on phones the field
 * gets the focus (and the keyboard comes up) once the sheet has slid in, as in iOS.
 */
function settleFocus(el: HTMLElement | null, phone: boolean) {
  const stage = document.getElementById('stage');
  if (stage) stage.scrollTop = stage.scrollLeft = 0;
  const field = document.activeElement;
  if (!el || !phone || !(field instanceof HTMLElement) || !el.contains(field)) return;
  field.blur();
  const refocus = () => {
    clearTimeout(timer);
    el.removeEventListener('animationend', onEnd);
    if (el.isConnected && !el.contains(document.activeElement)) field.focus({ preventScroll: true });
  };
  const onEnd = (e: AnimationEvent) => e.target === el && refocus();
  el.addEventListener('animationend', onEnd);
  const timer = setTimeout(refocus, 700);
  return () => {
    clearTimeout(timer);
    el.removeEventListener('animationend', onEnd);
  };
}

/** (A plain function: the React Compiler won't compile a hook that writes to an element's dataset) */
function halfHeight(el: HTMLDivElement | null) {
  if (!el?.classList.contains('sheet--compact')) return;
  const room = el.parentElement?.clientHeight ?? innerHeight;
  if (el.scrollHeight > room * 0.6) el.dataset.detent = 'medium';
  return () => {
    delete el.dataset.detent;
  };
}

/** One toast at a time, optionally with Undo. Swipe it sideways or down to put it away early. */
export function Toasts() {
  const t = useUI((s) => s.toast);
  const box = useRef<HTMLDivElement>(null);
  useLeaving(box, toastLeaving);
  return (
    <div ref={box} className={css.toasts} aria-live="polite">
      {t && <Toast key={t.id} t={t} />}
    </div>
  );
}

const toastLeaving = (el: HTMLElement) => (el.classList.contains(css.toast) ? css.leaving : null);

/** Keyed by its toast, so one that goes mid-swipe takes the swipe with it */
function Toast({ t }: { t: ToastSpec }) {
  useEffect(() => {
    const timer = setTimeout(() => dismissToast(t.id), t.ms);
    return () => clearTimeout(timer);
  }, [t]);
  const swipe = useSwipeAway(() => dismissToast(t.id));
  return (
    <div className={css.toast} style={{ '--ms': t.ms + 'ms' } as CSSProperties} {...swipe}>
      {t.icon && <Icon name={t.icon} size={26} />}
      <span className={css.msg}>{t.content}</span>
      {t.undo && (
        <button
          className={css.undo}
          onClick={() => {
            t.undo?.();
            dismissToast(t.id);
          }}
        >
          <Icon name="undo" size={22} />
          Undo
        </button>
      )}
    </div>
  );
}

/** Idle photo frame: slideshow with the clock, weather, next event and countdowns. Tap to go back to the last screen. */
export function Ambient({ active }: { active: boolean }) {
  const show = useRef<SlideshowHandle>(null);
  // Swipe sideways to flip through the photos (they follow the finger); a tap wakes the dashboard
  const swipe = useSwipeNav(show, wake);
  return (
    <div className={css.ambient} {...swipe}>
      <PhotoFrame active={active} showCountdowns slideshowRef={show} />
    </div>
  );
}

/**
 * Wake the dashboard from the photos with a tap, and only that: the photos wake on the finger lifting
 * and are gone at once, so the click the browser sends after it would land on whatever is under the
 * finger now (checking off a task). That click is swallowed.
 */
function wake(): void {
  setMode('day');
  const swallow = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  document.addEventListener('click', swallow, { capture: true, once: true });
  // (no click comes after some taps: don't eat a real one later)
  setTimeout(() => document.removeEventListener('click', swallow, { capture: true }), 600);
}

/** Sleep hours (sleep.ts): nothing on screen, backlight down. A tap wakes the dashboard. */
export function Sleep() {
  // The whole (black) screen is the wake button
  return <button className={css.sleep} aria-label="Wake the dashboard" onClick={() => setMode('day')} />;
}
