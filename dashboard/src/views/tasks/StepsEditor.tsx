// A task's steps in the task editor: type one and press Enter to add it, rename one in place, delete
// one, or hold its handle and drag it into order. The steps are kept in the editor until it's saved.
import { useRef, useState } from 'react';
import type { Step } from '../../data/types';
import { newId } from '../../data/store';
import { Icon } from '../../ui/Icon';
import { useHoldReorder } from '../../ui/useHoldReorder';
import css from './StepsEditor.module.css';

const MAX_STEPS = 30;

export function StepsEditor({ steps, onChange }: { steps: Step[]; onChange: (steps: Step[]) => void }) {
  const [adding, setAdding] = useState('');
  const add = () => {
    const title = adding.trim();
    if (!title || steps.length >= MAX_STEPS) return;
    onChange([...steps, { id: newId(), title }]);
    setAdding('');
  };
  // Dragged by the handle at the start of each row, which lifts sooner than a hold elsewhere would
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const byId = new Map(steps.map((s) => [s.id, s]));
  const { order, ghost, ghostStyle, itemProps } = useHoldReorder({
    ids: steps.map((s) => s.id),
    onCommit: (ids) => onChange(ids.map((id) => byId.get(id)!).filter(Boolean)),
    container: box,
    scroller: list,
    holdMs: 150,
  });
  const dragged = ghost && byId.get(ghost.id);
  return (
    <div className={css.steps} ref={box}>
      <div className={css.rows} ref={list}>
        {order.map((id) => {
          const s = byId.get(id);
          if (!s) return null;
          const { ref, ...hold } = itemProps(s.id);
          return (
            <div key={s.id} ref={ref} className={css.row + (ghost?.id === s.id ? ' ' + css.isLifted : '')}>
              <span className={css.grip} aria-hidden {...hold}>
                <Icon name="grip" size={20} />
              </span>
              <input
                aria-label="Step"
                defaultValue={s.title}
                enterKeyHint="done"
                maxLength={200}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                onBlur={(e) => {
                  const v = e.currentTarget.value.trim();
                  if (!v) e.currentTarget.value = s.title;
                  else if (v !== s.title) onChange(steps.map((x) => (x.id === s.id ? { ...x, title: v } : x)));
                }}
              />
              <button
                className="icon-btn"
                aria-label={`Delete ${s.title}`}
                onClick={() => onChange(steps.filter((x) => x.id !== s.id))}
              >
                <Icon name="x" size={20} />
              </button>
            </div>
          );
        })}
      </div>
      {steps.length < MAX_STEPS && (
        <div className={css.row + ' ' + css.addRow}>
          <Icon name="plus" size={20} />
          <input
            placeholder={steps.length ? 'Add another step' : 'Add a step (optional)'}
            value={adding}
            enterKeyHint="next"
            maxLength={200}
            onChange={(e) => setAdding(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
            }}
          />
          {adding.trim() && (
            <button className="btn btn--solid" onClick={add}>
              Add
            </button>
          )}
        </div>
      )}
      {dragged && (
        <div className={css.row + ' ' + css.rowGhost} style={ghostStyle}>
          <span className={css.grip}>
            <Icon name="grip" size={20} />
          </span>
          <span className={css.ghostName}>{dragged.title}</span>
        </div>
      )}
    </div>
  );
}
