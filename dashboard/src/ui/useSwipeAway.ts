// Swipe something away: it follows the finger sideways or down, fading as it goes. Let go far enough
// along, or flick it, and it slides off; otherwise it springs back. A swipe can start on a button inside
// it without pressing it. Give it `touch-action: none`, or the browser takes the swipe for a scroll.
import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { useTouchGuard } from './touchGuard';

const DECIDE = 8; // px of movement before it's a swipe, not a tap
const FAR = { x: 90, y: 36 }; // px it has to go to be let go of
const FLICK = 0.5; // px per ms, for a shorter swipe
const FLICK_MIN = 16; // px a flick has to go
const OUT_MS = 160;

export function useSwipeAway(onAway: () => void) {
  const g = useRef<{
    x0: number;
    y0: number;
    /** When it started to move (not when it was touched: a finger can rest before a flick) */
    t0: number;
    pointer: number;
    scale: number;
    /** Which way it's going, once that's clear */
    axis: 'x' | 'y' | null;
    /** How far it's gone that way */
    by: number;
  } | null>(null);

  const place = (el: HTMLElement, axis: 'x' | 'y', by: number) => {
    el.style.transform = axis === 'x' ? `translateX(${by}px)` : `translateY(${by}px)`;
    el.style.opacity = String(Math.max(0.2, 1 - Math.abs(by) / (FAR[axis] * 3)));
  };
  const end = (e: ReactPointerEvent<HTMLElement>, letGo: boolean) => {
    const s = g.current;
    if (!s || e.pointerId !== s.pointer) return;
    g.current = null;
    if (!s.axis) return;
    const el = e.currentTarget;
    const far = Math.abs(s.by);
    const flicked = far > FLICK_MIN && far / Math.max(1, e.timeStamp - s.t0) > FLICK;
    el.style.transition = `transform ${OUT_MS}ms ease-out, opacity ${OUT_MS}ms ease-out`;
    if (letGo && (far > FAR[s.axis] || flicked)) {
      const size = s.axis === 'x' ? el.offsetWidth : el.offsetHeight;
      place(el, s.axis, Math.sign(s.by) * (size + far));
      el.style.opacity = '0';
      el.style.pointerEvents = 'none';
      setTimeout(onAway, OUT_MS);
    } else {
      el.style.transform = '';
      el.style.opacity = '';
    }
  };

  // Every way it moves is the swipe's (it's touch-action: none), so nothing to leave to scrolling
  const ref = useTouchGuard(() => g.current !== null);

  /** Spread on the thing to swipe */
  return {
    ref,
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      // A second finger doesn't take over
      if (e.button !== 0 || (g.current && g.current.pointer !== e.pointerId)) return;
      const el = e.currentTarget;
      g.current = {
        x0: e.clientX,
        y0: e.clientY,
        t0: 0,
        pointer: e.pointerId,
        // The frame's stage is CSS-scaled; client px ÷ scale = layout px
        scale: el.getBoundingClientRect().width / el.offsetWidth || 1,
        axis: null,
        by: 0,
      };
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const s = g.current;
      if (!s || e.pointerId !== s.pointer) return;
      // A mouse let go of outside, before it was a swipe
      if (!e.buttons) {
        g.current = null;
        return;
      }
      const dx = (e.clientX - s.x0) / s.scale,
        dy = (e.clientY - s.y0) / s.scale;
      const el = e.currentTarget;
      if (!s.axis) {
        if (Math.hypot(dx, dy) < DECIDE) return;
        s.t0 = e.timeStamp;
        s.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        // From here the pointer is this element's, so letting go over a button inside isn't a tap on it
        el.setPointerCapture(e.pointerId);
        el.style.transition = 'none';
        el.style.animation = 'none'; // still sliding in
      }
      // Down only, not up
      s.by = s.axis === 'x' ? dx : Math.max(0, dy);
      place(el, s.axis, s.by);
    },
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => end(e, true),
    onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => end(e, false),
  };
}
