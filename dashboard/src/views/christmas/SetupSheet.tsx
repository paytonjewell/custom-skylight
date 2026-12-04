// The Christmas events, the get-togethers (each gift is for one), and the family groups (which band the people on the
// page): add, rename in place, put in order by their handles (the order of the tabs and bands on the
// page), delete. Deleting asks first, saying what it touches; the gifts or people
// stay, without one.
import { useRef, useState } from 'react';
import { useHoldReorder } from '../../ui/useHoldReorder';
import { openSheet } from '../../app/ui';
import { addXmas, deleteXmas, renameXmas, reorderXmas } from '../../data/christmas';
import { useData } from '../../data/store';
import type { Christmas } from '../../data/types';
import { pluralize } from '../../lib/fmt';
import { Icon } from '../../ui/Icon';
import { SheetHeader } from '../../ui/headers';
import css from './ChristmasSheets.module.css';

export function openSetup(): void {
  openSheet(() => <Setup />, { cls: 'sheet--top ' + css.sheet });
}

function Setup() {
  const { christmas: c } = useData('christmas');
  return (
    <div className={'sheet-pad ' + css.form}>
      <SheetHeader kicker="Christmas" title="Events & groups" />
      <Section
        c={c}
        kind="events"
        label="Events"
        icon="calendar"
        placeholder="Add an event, like Christmas Eve"
        uses={(id) => {
          const n = c.gifts.filter((g) => g.event === id).length;
          return n ? `${n} ${pluralize(n, 'gift')} will have no event` : '';
        }}
      />
      <Section
        c={c}
        kind="groups"
        label="Family groups"
        icon="users"
        placeholder="Add a group, like Mom’s side"
        uses={(id) => {
          const n = c.people.filter((p) => p.group === id).length;
          return n ? `${n} ${pluralize(n, 'person', 'people')} will have no group` : '';
        }}
      />
    </div>
  );
}

function Section({
  c,
  kind,
  label,
  icon,
  placeholder,
  uses,
}: {
  c: Christmas;
  kind: 'events' | 'groups';
  label: string;
  icon: 'calendar' | 'users';
  placeholder: string;
  /** What deleting one leaves without it, if anything */
  uses: (id: string) => string;
}) {
  const [adding, setAdding] = useState('');
  const [asking, setAsking] = useState<string | null>(null);
  const add = () => {
    if (!adding.trim()) return;
    addXmas(kind, adding.trim());
    setAdding('');
  };
  // Dragged by the handle at the start of each row, which lifts sooner than a hold elsewhere would
  const box = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const items = c[kind];
  const { order, ghost, ghostStyle, itemProps } = useHoldReorder({
    ids: items.map((x) => x.id),
    onCommit: (ids) => reorderXmas(kind, ids),
    container: box,
    scroller: list,
    holdMs: 150,
  });
  const byId = new Map(items.map((x) => [x.id, x]));
  const dragged = ghost && byId.get(ghost.id);
  return (
    <section className={css.section} ref={box}>
      <div className="label">{label}</div>
      <div className={css.rows}>
        <div className={css.rows + ' ' + css.movable} ref={list}>
          {order.map((id) => {
            const x = byId.get(id);
            if (!x) return null;
            const { ref, ...hold } = itemProps(x.id);
            return asking === x.id ? (
              <div key={x.id} ref={ref} className={css.row + ' ' + css.asking}>
                <span className={css.askText}>
                  Delete <b>{x.name}</b>?{uses(x.id) && <small>{uses(x.id)}</small>}
                </span>
                <button className="btn btn--ghost" onClick={() => setAsking(null)}>
                  Keep
                </button>
                <button
                  className="btn btn--danger"
                  onClick={() => {
                    deleteXmas(kind, x.id);
                    setAsking(null);
                  }}
                >
                  Delete
                </button>
              </div>
            ) : (
              <div key={x.id} ref={ref} className={css.row + (ghost?.id === x.id ? ' ' + css.isLifted : '')}>
                <span className={css.grip} aria-hidden {...hold}>
                  <Icon name="grip" size={20} />
                </span>
                <Icon name={icon} size={20} />
                <input
                  aria-label="Name"
                  defaultValue={x.name}
                  enterKeyHint="done"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  onBlur={(e) => {
                    const v = e.currentTarget.value.trim();
                    if (!v) e.currentTarget.value = x.name;
                    else if (v !== x.name) renameXmas(kind, x.id, v);
                  }}
                />
                <button className="icon-btn" aria-label={`Delete ${x.name}`} onClick={() => setAsking(x.id)}>
                  <Icon name="trash" size={20} />
                </button>
              </div>
            );
          })}
        </div>
        <div className={css.row + ' ' + css.addRow}>
          <Icon name="plus" size={20} />
          <input
            placeholder={placeholder}
            value={adding}
            enterKeyHint="done"
            onChange={(e) => setAdding(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') add();
            }}
          />
          {adding.trim() && (
            <button className="btn btn--solid" onClick={add}>
              Add
            </button>
          )}
        </div>
      </div>
      {dragged && (
        <div className={css.row + ' ' + css.rowGhost} style={ghostStyle}>
          <span className={css.grip}>
            <Icon name="grip" size={20} />
          </span>
          <Icon name={icon} size={20} />
          <span className={css.ghostName}>{dragged.name}</span>
        </div>
      )}
    </section>
  );
}
