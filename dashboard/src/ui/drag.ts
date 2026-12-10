// How every swipe and drag reads a finger, so they all feel the same: a press becomes a drag once it
// has moved SLOP px (less is a tap), and then belongs to one direction for the rest of the touch;
// distances are in the element's own px (the frame's stage is zoomed, so client px are smaller); and
// how fast it was moving at the end says whether it was a flick. Each gesture keeps its own events
// (pointer or touch) and what it does with the drag (useSwipeAway, useSwipeReveal, Pager, the
// slideshow, a phone sheet's drag to close, pull to refresh).

/** px a finger moves before a press is a drag; a tap moves less */
const SLOP = 8;
/** px per ms: let go moving faster than this and it was a flick */
const FLICK = 0.5;

export type Axis = 'x' | 'y';

export interface Drag {
  /** Movement since the press, in the element's own px */
  dx: number;
  dy: number;
  /** The direction it took once past SLOP; null until then */
  axis: Axis | null;
  /** Speed along that direction in px per ms (signed, recent moves counting most) */
  speed: number;
}

/** How much an element is scaled on screen: client px ÷ this = the element's own px */
export const scaleOf = (el: Element) => el.getBoundingClientRect().width / (el as HTMLElement).offsetWidth || 1;

/**
 * Follows one press from (x0, y0) at time t0 (client px, event time). Feed `move` each position and
 * it returns the drag so far. `sideways` above 1 asks for a clearly sideways move before it's 'x'
 * (pages that also scroll up and down).
 */
export function trackDrag(x0: number, y0: number, t0: number, { scale = 1, sideways = 1 } = {}) {
  let axis: Axis | null = null;
  let last = { x: x0, y: y0, t: t0 };
  let speed = 0;
  return {
    move(x: number, y: number, t: number): Drag {
      const dx = (x - x0) / scale,
        dy = (y - y0) / scale;
      if (!axis) {
        if (Math.hypot(dx, dy) < SLOP) return { dx, dy, axis, speed };
        axis = Math.abs(dx) > Math.abs(dy) * sideways ? 'x' : 'y';
        // Speed counts from when it started moving, not from the press (a finger can rest first)
        last = { x, y, t };
        return { dx, dy, axis, speed };
      }
      const dt = t - last.t;
      if (dt > 0) speed = 0.7 * ((axis === 'x' ? x - last.x : y - last.y) / scale / dt) + 0.3 * speed;
      last = { x, y, t };
      return { dx, dy, axis, speed };
    },
  };
}

/** Let go moving fast enough (and far enough, `min` px) to count as a flick in its direction */
export const flicked = (d: Drag, min = 16) => Math.abs(d.axis === 'x' ? d.dx : d.dy) > min && Math.abs(d.speed) > FLICK;
