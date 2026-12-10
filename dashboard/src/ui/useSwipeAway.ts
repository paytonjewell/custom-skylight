// Swipe something away: it follows the finger sideways or down, fading as it goes. Let go far enough
// along, or flick it, and it slides off; otherwise it springs back. A swipe can start on a button inside
// it without pressing it. Give it `touch-action: none`, or the browser takes the swipe for a scroll.
import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { flicked, scaleOf, trackDrag, type Axis, type Drag } from './drag';
import { useTouchGuard } from './touchGuard';

const FAR = { x: 90, y: 36 }; // px it has to go to be let go of
const OUT_MS = 160;

/** How far it's gone along its direction (down only, not up) */
const along = (d: Drag) => (d.axis === 'x' ? d.dx : Math.max(0, d.dy));

export function useSwipeAway(onAway: () => void) {
  const g = useRef<{ pointer: number; track: ReturnType<typeof trackDrag>; drag: Drag | null } | null>(null);

  const place = (el: HTMLElement, axis: Axis, by: number) => {
    el.style.transform = axis === 'x' ? `translateX(${by}px)` : `translateY(${by}px)`;
    el.style.opacity = String(Math.max(0.2, 1 - Math.abs(by) / (FAR[axis] * 3)));
  };
  const end = (e: ReactPointerEvent<HTMLElement>, letGo: boolean) => {
    const s = g.current;
    if (!s || e.pointerId !== s.pointer) return;
    g.current = null;
    const d = s.drag;
    if (!d?.axis) return;
    const el = e.currentTarget;
    const by = along(d);
    el.style.transition = `transform ${OUT_MS}ms ease-out, opacity ${OUT_MS}ms ease-out`;
    if (letGo && (Math.abs(by) > FAR[d.axis] || (flicked(d) && Math.sign(d.speed) === Math.sign(by)))) {
      const size = d.axis === 'x' ? el.offsetWidth : el.offsetHeight;
      place(el, d.axis, Math.sign(by) * (size + Math.abs(by)));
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
      const scale = scaleOf(e.currentTarget);
      g.current = { pointer: e.pointerId, track: trackDrag(e.clientX, e.clientY, e.timeStamp, { scale }), drag: null };
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const s = g.current;
      if (!s || e.pointerId !== s.pointer) return;
      // A mouse let go of outside, before it was a swipe
      if (!e.buttons) {
        g.current = null;
        return;
      }
      const started = !!s.drag?.axis;
      const d = s.track.move(e.clientX, e.clientY, e.timeStamp);
      s.drag = d;
      if (!d.axis) return;
      const el = e.currentTarget;
      if (!started) {
        // From here the pointer is this element's, so letting go over a button inside isn't a tap on it
        el.setPointerCapture(e.pointerId);
        el.style.transition = 'none';
        el.style.animation = 'none'; // still sliding in
      }
      place(el, d.axis, along(d));
    },
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => end(e, true),
    onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => end(e, false),
  };
}
