// Swipe a row sideways to reveal an action behind it: swiping left shows the action at the row's end
// (e.g. delete), swiping right shows the one at its start (e.g. edit). Works with useHoldReorder on the
// same row: moving sideways before the hold finishes cancels the hold and becomes a swipe, and a swipe
// never starts while the row is lifted for dragging. Vertical moves are left to scrolling.
//
// A full swipe (as in iOS): drag on past about half the row and it arms, the outer action filling the
// space; let go armed and the row slides all the way off and that action runs (`onFull`). Drag back
// before letting go and it disarms.
import { useEffect, useEffectEvent, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

/** How far the row slides to show an action, in layout px */
export const REVEAL = 88;
const DECIDE = 10; // px of movement before deciding swipe vs scroll
/** Past this share of the row's width a swipe arms (and below DISARM it lets go again) */
const ARM = 0.55;
const DISARM = 0.5;
/** How long the row takes to slide off before its action runs */
const FLING_MS = 200;

/** Which action is showing: 'start' (row swiped right) or 'end' (row swiped left) */
export type SwipeSide = 'start' | 'end';

export function useSwipeReveal({
  open,
  onOpenChange,
  start = false,
  end = false,
  startWidth = REVEAL,
  endWidth = REVEAL,
  disabled,
  onFull,
}: {
  /** The side that's open (the parent keeps one row open at a time) */
  open: SwipeSide | null;
  onOpenChange: (side: SwipeSide | null) => void;
  /** Which sides have an action */
  start?: boolean;
  end?: boolean;
  /** How far each side slides open (px; default REVEAL), e.g. wider for two buttons */
  startWidth?: number;
  endWidth?: number;
  /** e.g. while the row is being dragged or edited */
  disabled?: boolean;
  /** A full swipe to that side: run its outer action. Without it, a swipe only opens. */
  onFull?: (side: SwipeSide) => void;
}) {
  const [live, setLive] = useState<number | null>(null); // offset while the finger is down
  const [armed, setArmed] = useState<SwipeSide | null>(null);
  /** Let go armed: the row slides off to this side, then its action runs */
  const [flung, setFlung] = useState<{ side: SwipeSide; width: number } | null>(null);
  const g = useRef<{
    x0: number;
    y0: number;
    pointer: number;
    base: number;
    scale: number;
    horizontal: boolean | null;
    /** The row's width (layout px) */
    width: number;
  } | null>(null);
  const runFull = useEffectEvent((side: SwipeSide) => onFull?.(side));
  useEffect(() => {
    if (!flung) return;
    const t = setTimeout(() => {
      setFlung(null);
      runFull(flung.side);
    }, FLING_MS);
    return () => clearTimeout(t);
  }, [flung]);
  /** A swipe just ended: the click the browser fires after it isn't a tap */
  const swiped = useRef(false);

  const stop = () => {
    g.current = null;
    setLive(null);
    setArmed(null);
  };
  const resting = open === 'end' ? -endWidth : open === 'start' ? startWidth : 0;
  const flungTo = flung ? (flung.side === 'end' ? -flung.width : flung.width) : null;

  return {
    /** Current offset (px; negative = swiped left) for the sliding part */
    offset: flungTo ?? live ?? resting,
    /** The finger is moving the row (turn transitions off) */
    swiping: live !== null,
    /** A full swipe that will run its action if let go now (or that's sliding off to run it) */
    armed: flung?.side ?? armed,
    /** True (once) if the last click came at the end of a swipe; call from the row's click handler */
    consumeSwipe: () => {
      const s = swiped.current;
      swiped.current = false;
      return s;
    },
    /** Spread on the sliding part */
    handlers: {
      onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
        if (e.button !== 0 || disabled) return;
        const el = e.currentTarget;
        g.current = {
          x0: e.clientX,
          y0: e.clientY,
          pointer: e.pointerId,
          base: resting,
          horizontal: null,
          // The frame's stage is CSS-scaled; client px ÷ scale = layout px
          scale: el.getBoundingClientRect().width / el.offsetWidth || 1,
          width: el.offsetWidth,
        };
        swiped.current = false;
      },
      onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
        const s = g.current;
        if (!s || e.pointerId !== s.pointer) return;
        if (disabled) return stop();
        const mx = e.clientX - s.x0,
          my = e.clientY - s.y0;
        if (s.horizontal === null) {
          if (Math.hypot(mx, my) < DECIDE) return;
          s.horizontal = Math.abs(mx) > Math.abs(my);
          if (!s.horizontal) {
            g.current = null; // a scroll
            return;
          }
          e.currentTarget.setPointerCapture(e.pointerId);
          swiped.current = true;
        }
        let x = s.base + mx / s.scale;
        // Each side stops at its width (or, with a full swipe, follows on to it); one without an
        // action barely moves
        const pull = onFull ? 0.85 : 0.3;
        const max = start ? startWidth : 0,
          min = end ? -endWidth : 0;
        if (x > max) x = max + (x - max) * (start ? pull : 0.15);
        else if (x < min) x = min + (x - min) * (end ? pull : 0.15);
        x = Math.max(-s.width, Math.min(s.width, x)); // never past the row's own edge
        setLive(x);
        if (onFull) {
          const share = Math.abs(x) / s.width;
          const side: SwipeSide = x < 0 ? 'end' : 'start';
          const has = side === 'end' ? end : start;
          if (has && share > ARM) setArmed(side);
          else if (share < DISARM || !has) setArmed(null);
        }
      },
      onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
        const s = g.current;
        if (!s || e.pointerId !== s.pointer) return;
        if (s.horizontal && armed) {
          // Slide all the way off, then run the action (the effect above)
          setFlung({ side: armed, width: s.width });
          onOpenChange(null);
        } else if (s.horizontal && live !== null) {
          onOpenChange(end && live < -endWidth / 2 ? 'end' : start && live > startWidth / 2 ? 'start' : null);
        }
        stop();
      },
      onPointerCancel: stop,
    },
  };
}
