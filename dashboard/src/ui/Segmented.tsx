import { useRef, type PointerEvent as ReactPointerEvent, type ReactNode, type Ref, type RefObject } from 'react';
import { useThumb } from './useThumb';
import { haptic } from '../app/haptics';

/** What useHoldReorder puts on each tab, when the tabs can be put in another order */
interface MoveProps {
  ref: (el: HTMLElement | null) => void;
  onPointerDown: (e: ReactPointerEvent) => void;
  onContextMenu: (e: { preventDefault(): void }) => void;
  onClickCapture: (e: { preventDefault(): void; stopPropagation(): void }) => void;
}

interface Props<T extends string> {
  options: readonly (readonly [T, ReactNode])[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  /** Hold a tab, then drag it to reorder (useHoldReorder's itemProps) */
  move?: (value: T) => MoveProps;
  /** The tab being moved: an empty slot where it will go */
  lifted?: T;
  /** The row of tabs (useHoldReorder measures tabs from it) */
  boxRef?: Ref<HTMLDivElement>;
}

/** Row of tabs with one selected (calendar modes, routines, stores, news topics, photo layouts) */
export function Segmented<T extends string>({ options, value, onChange, className, move, lifted, boxRef }: Props<T>) {
  const box = useRef<HTMLDivElement>(null);
  const thumb = useThumb(box, value);
  // While a tab is held to move it, the tabs slide about on their own: the chosen one shows its own
  // highlight then, and the sliding one steps aside
  const sliding = lifted === undefined;
  return (
    <div
      className={'seg' + (sliding ? ' has-thumb' : '') + (className ? ' ' + className : '')}
      ref={(el) => {
        box.current = el;
        setRef(boxRef, el);
      }}
    >
      <span className="seg-thumb" ref={thumb} aria-hidden="true" />
      {options.map(([v, label]) => (
        <button
          key={v}
          {...move?.(v)}
          className={(v === value ? 'is-on' : '') + (v === lifted ? ' is-lifted' : '')}
          data-on={(sliding && v === value) || undefined}
          onClick={() => {
            if (v !== value) haptic('tick');
            onChange(v);
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function setRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') ref(value);
  else if (ref) (ref as RefObject<T | null>).current = value;
}
