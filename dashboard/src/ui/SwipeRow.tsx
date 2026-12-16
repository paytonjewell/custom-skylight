// A row you can tap, or swipe sideways to reveal actions behind it: `start` actions (swipe right, e.g.
// Edit) and `end` actions (swipe left, e.g. Delete). Used by tasks, habits, checklists and groceries.
// The parent keeps one row open at a time via `open` / `onOpenChange`.
//
// Press-and-hold dragging (useHoldReorder's itemProps, or useDragDrop's bind) goes in `rowProps`: a
// quick sideways move still swipes, and pressing an action never lifts the row. While open, a tap on
// the row just closes it. `data-open="start"|"end"` is on the row while it's swiped, for styling.
//
// Swiped all the way (past about half the row), the outer action of that side fills the space; let
// go then and the row slides off and that action runs (Delete, Edit…), as in iOS.
import { tappable } from './tappable';
import { useEffect, useState, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react';
import { REVEAL, useSwipeReveal, type SwipeSide } from './useSwipeReveal';
import { Icon } from './Icon';
import { haptic } from '../app/haptics';
import type { IconName } from './icons';
import css from './SwipeRow.module.css';

export interface SwipeAction {
  icon: IconName;
  /** Its accessible name ("Delete milk") */
  label: string;
  run: () => void;
  /** Colour: edit (accent), delete (alert), later (ink), remind (amber), move (ink, with `text`) */
  tone: 'edit' | 'delete' | 'later' | 'remind' | 'move';
  /** Words under the icon */
  text?: string;
  iconSize?: number;
}

export function SwipeRow({
  open,
  onOpenChange,
  start = [],
  end = [],
  onTap,
  disabled,
  className,
  slideClass,
  style,
  rowProps,
  children,
}: {
  open: SwipeSide | null;
  onOpenChange: (side: SwipeSide | null) => void;
  start?: SwipeAction[];
  end?: SwipeAction[];
  /** A tap on the row (not after a swipe, and not while it's open) */
  onTap?: () => void;
  /** No swiping (e.g. while it's being dragged or edited) */
  disabled?: boolean;
  className?: string;
  /** Classes for the sliding part (the visible card) */
  slideClass?: string;
  style?: CSSProperties;
  /** Spread on the row: drag handling, data attributes */
  rowProps?: HTMLAttributes<HTMLDivElement> & Record<`data-${string}`, string | undefined>;
  children: ReactNode;
}) {
  const swipe = useSwipeReveal({
    open,
    onOpenChange,
    start: start.length > 0,
    end: end.length > 0,
    startWidth: REVEAL * Math.max(1, start.length),
    endWidth: REVEAL * Math.max(1, end.length),
    disabled,
    // The outer action (the one at the row's edge)
    onFull: (s) => (s === 'start' ? start : end)[0]?.run(),
  });
  // Arming and disarming animate even under the finger: the outer action visibly takes over
  const armed = swipe.armed;
  const [arming, setArming] = useState(false);
  useEffect(() => {
    if (armed) haptic('tick');
    setArming(true);
    const t = setTimeout(() => setArming(false), 220);
    return () => clearTimeout(t);
  }, [armed]);
  const side = swipe.offset > 0 ? 'start' : swipe.offset < 0 ? 'end' : undefined;
  // How far the open side is uncovered (0…1), for its icons to come in with it
  const sideWidth = side === 'start' ? REVEAL * start.length : REVEAL * end.length;
  const reveal = side ? Math.min(1, Math.abs(swipe.offset) / sideWidth) : 0;
  return (
    <div
      {...rowProps}
      // A sideways swipe here is the row's own, not a change of page (src/app/launcher.ts)
      data-swipes=""
      className={css.row + (className ? ' ' + className : '')}
      // --open: the px uncovered, which the open side's actions share
      style={
        { ...rowProps?.style, ...style, '--reveal': reveal, '--open': Math.abs(swipe.offset) + 'px' } as CSSProperties
      }
      data-open={side}
      data-swiping={swipe.swiping || undefined}
      data-armed={armed ?? undefined}
      data-arming={arming || undefined}
      role="button"
      tabIndex={0}
      {...tappable(() => {
        if (swipe.consumeSwipe()) return;
        if (open) return onOpenChange(null);
        onTap?.();
      })}
    >
      {start.map((a, i) => (
        <ActionButton
          key={a.label}
          a={a}
          at="start"
          i={i}
          n={start.length}
          shown={open === 'start'}
          onOpenChange={onOpenChange}
        />
      ))}
      {end.map((a, i) => (
        <ActionButton
          key={a.label}
          a={a}
          at="end"
          i={i}
          n={end.length}
          shown={open === 'end'}
          onOpenChange={onOpenChange}
        />
      ))}
      <div
        className={css.slide + (swipe.swiping ? ' ' + css.swiping : '') + (slideClass ? ' ' + slideClass : '')}
        style={swipe.offset ? { transform: `translateX(${swipe.offset}px)` } : undefined}
        {...swipe.handlers}
      >
        {children}
      </div>
    </div>
  );
}

function ActionButton({
  a,
  at,
  i,
  n,
  shown,
  onOpenChange,
}: {
  a: SwipeAction;
  at: SwipeSide;
  /** Its place from the row's edge, of `n` on its side */
  i: number;
  n: number;
  shown: boolean;
  onOpenChange: (side: SwipeSide | null) => void;
}) {
  return (
    <button
      className={css.action + ' ' + css[a.tone] + ' ' + css[at] + (i === 0 ? ' ' + css.outer : '')}
      // Each takes an equal share of the uncovered part, so none is ever under the (see-through) card
      style={{ '--i': i, '--n': n } as CSSProperties}
      aria-label={a.label}
      tabIndex={shown ? 0 : -1}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onOpenChange(null);
        a.run();
      }}
    >
      <Icon name={a.icon} size={a.iconSize ?? 24} />
      {a.text && <span>{a.text}</span>}
    </button>
  );
}

// The usual actions, named for what they do to `what` (the row's title, for their accessible names)
export const editAction = (what: string, run: () => void): SwipeAction => ({
  icon: 'edit',
  tone: 'edit',
  label: 'Edit ' + what,
  run,
});
export const deleteAction = (what: string, run: () => void): SwipeAction => ({
  icon: 'trash',
  tone: 'delete',
  label: 'Delete ' + what,
  run,
  iconSize: 26,
});
export const laterAction = (what: string, run: () => void): SwipeAction => ({
  icon: 'later',
  tone: 'later',
  label: 'Move to tomorrow: ' + what,
  run,
  iconSize: 28,
});
