// Sideways paging through days, weeks or months, like a carousel: the page before and after are drawn
// just off either side, and the strip of three follows the finger, so the next page slides into view
// as the current one leaves. Let go past a short distance (or flick) and it settles on the next page;
// otherwise it springs back. Arrows use `go` (through the handle) for the same motion.
//
// Pages are keyed by their absolute position (index + offset), so when the strip settles the page
// that slid in keeps its state (e.g. its scroll) as it becomes the current one. Vertical scrolling
// inside pages is left to the browser (touch-action: pan-y), and a swipe is never also a tap.
//
// With `has`, the pages run out (News topics): past the first or last one the strip only gives a
// little under the finger, then springs back.
import { useImperativeHandle, useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';
import { flicked, scaleOf, trackDrag, type Drag } from './drag';

export interface PagerHandle {
  /** Slide to the next (1) or previous (-1) page */
  go: (dir: 1 | -1) => void;
}

/** Distance (px) or quick flick that turns the page */
const TURN = 70;
const MS = 280;
const EASE = 'cubic-bezier(.2, .8, .3, 1)';
/** Space between pages while they move (px); at rest the current page sits where it would without it */
const GAP = 24;

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Pager({
  index,
  render,
  onStep,
  handle,
  className,
  pageClass,
  has = () => true,
}: {
  /** The current page's position; changes by ±1 as onStep is applied */
  index: number;
  /** A page: 0 the current one, -1 before, 1 after */
  render: (offset: -1 | 0 | 1) => ReactNode;
  onStep: (dir: 1 | -1) => void;
  handle?: Ref<PagerHandle>;
  className?: string;
  pageClass?: string;
  /** Whether there's a page that way (default: always) */
  has?: (dir: 1 | -1) => boolean;
}) {
  const strip = useRef<HTMLDivElement>(null);
  /** The finger on the pages: its drag so far, whether it's sideways (decided once), and how far the strip has moved */
  const drag = useRef<{
    track: ReturnType<typeof trackDrag>;
    d: Drag | null;
    horiz: boolean | null;
    dx: number;
  } | null>(null);
  const swiped = useRef(false);
  /** Settling onto a new page: the strip is put back to the middle once it has been drawn */
  const settling = useRef(false);
  const busy = useRef(false);

  const place = (dx: number, dir: 0 | 1 | -1, ms: number) => {
    const el = strip.current;
    if (!el) return;
    // While it moves, the strip is drawn once and slid. Without this the browser redraws it every
    // frame to keep the text sharp, which stuttered the busy Home week on the Apolosign (16 redraws a
    // swipe, frames up to 250ms). At rest it goes back to normal (crisp text), from the transition's end.
    el.style.willChange = dx || dir || ms ? 'transform' : '';
    el.style.transition = ms ? `transform ${ms}ms ${EASE}` : 'none';
    el.style.transform = `translate3d(calc(${-100 / 3 - (dir * 100) / 3}% + ${dx}px), 0, 0)`;
  };

  // After a step has been drawn, the new current page is in the middle again: no motion, no flash
  useLayoutEffect(() => {
    if (!settling.current) return;
    settling.current = false;
    place(0, 0, 0);
    busy.current = false;
  });

  const settle = (dir: 1 | -1, ms: number) => {
    busy.current = true;
    place(0, dir, ms);
    setTimeout(() => {
      settling.current = true;
      onStep(dir);
    }, ms);
  };

  const go = (dir: 1 | -1) => {
    if (busy.current || !has(dir)) return;
    if (reduced()) return onStep(dir);
    settle(dir, MS);
  };
  useImperativeHandle(handle, () => ({ go }));

  return (
    <div
      className={'pager' + (className ? ' ' + className : '')}
      style={{ overflow: 'hidden', touchAction: 'pan-y', margin: `0 ${-GAP / 2}px` }}
      onPointerDown={(e) => {
        if (busy.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
        // Clearly sideways to turn a page: a slanted drag is left to scrolling the page up and down
        const track = trackDrag(e.clientX, e.clientY, e.timeStamp, { scale: scaleOf(e.currentTarget), sideways: 1.2 });
        drag.current = { track, d: null, horiz: null, dx: 0 };
        swiped.current = false;
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        // Something was picked up (held, then dragged): the finger is moving that, not the pages
        if (document.documentElement.hasAttribute('data-dragging')) {
          if (d.horiz) place(0, 0, MS);
          drag.current = null;
          return;
        }
        const m = d.track.move(e.clientX, e.clientY, e.timeStamp);
        d.d = m;
        if (!m.axis) return;
        // Decided once: a sideways swipe, or a vertical scroll
        if (d.horiz === null) {
          d.horiz = m.axis === 'x';
          // Keep getting the finger's moves even if it leaves the area
          if (d.horiz) e.currentTarget.setPointerCapture?.(e.pointerId);
        }
        if (!d.horiz) return;
        // No page that way: resist, a third of the finger's distance
        d.dx = has(m.dx < 0 ? 1 : -1) ? m.dx : m.dx / 3;
        swiped.current = true;
        place(d.dx, 0, 0);
      }}
      onPointerUp={() => {
        const d = drag.current;
        drag.current = null;
        if (!d?.horiz || !d.d) return;
        const w = strip.current ? strip.current.offsetWidth / 3 : 1;
        const fast = flicked(d.d, 30) && Math.sign(d.d.speed) === Math.sign(d.dx);
        if (Math.abs(d.dx) < TURN && !fast) return place(0, 0, MS); // spring back
        const dir: 1 | -1 = d.dx < 0 ? 1 : -1;
        if (!has(dir)) return place(0, 0, MS);
        if (reduced()) {
          place(0, 0, 0);
          return onStep(dir);
        }
        // The rest of the way takes less time the further the finger already moved it
        settle(dir, Math.round(MS * Math.max(0.4, 1 - Math.abs(d.dx) / w)));
      }}
      onPointerCancel={() => {
        if (drag.current?.horiz) place(0, 0, MS);
        drag.current = null;
      }}
      onClickCapture={(e) => {
        if (swiped.current) {
          e.stopPropagation();
          e.preventDefault();
          swiped.current = false;
        }
      }}
    >
      <div
        ref={strip}
        style={{ display: 'flex', width: '300%', height: '100%', transform: `translate3d(${-100 / 3}%, 0, 0)` }}
        // A spring back ends at rest (a settle is put back by the layout effect)
        onTransitionEnd={(e) => {
          if (e.target === e.currentTarget && !drag.current) e.currentTarget.style.willChange = '';
        }}
      >
        {([-1, 0, 1] as const).map((off) => (
          <div
            key={index + off}
            className={pageClass}
            style={{
              width: `${100 / 3}%`,
              flex: 'none',
              height: '100%',
              position: 'relative',
              padding: `0 ${GAP / 2}px`,
              boxSizing: 'border-box',
            }}
            aria-hidden={off !== 0}
            inert={off !== 0}
          >
            {render(off)}
          </div>
        ))}
      </div>
    </div>
  );
}
