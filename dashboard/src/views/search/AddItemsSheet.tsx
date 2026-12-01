// Add groceries or kitchen items by name, one after another: it stays open, ready for the next. Opened
// from search's Grocery and Inventory buttons when nothing's typed.
import { useRef, useState } from 'react';
import { PLACES, type Place } from '../../data/kitchen';
import { placeFor } from '../../data/kitchenActions';
import { knownGroceries } from '../../data/select';
import { useData } from '../../data/store';
import { closeSheet, openSheet } from '../../app/ui';
import { AddBar } from '../../ui/AddBar';
import { Chip } from '../../ui/Chip';
import { SheetHeader } from '../../ui/headers';
import { PLACE_EMOJI } from '../recipes/Inventory';
// (quickAdd opens this sheet too: the two only call each other from taps, so the cycle is harmless)
import { addGroceryByName, addInventoryByName } from './quickAdd';
import css from './AddItemsSheet.module.css';

type Kind = 'grocery' | 'inventory';

export function openAddItems(kind: Kind): void {
  openSheet(() => <AddItems kind={kind} />, { cls: 'sheet--top' });
}

function AddItems({ kind }: { kind: Kind }) {
  const data = useData('catalog', 'groceryNames', 'inventoryNames');
  const [name, setName] = useState('');
  /** Where a kitchen item goes: chosen, else where that name was kept before or a guess */
  const [chosen, setChosen] = useState<Place | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const typed = name.trim();
  const place = chosen ?? (typed ? placeFor(typed) : null);

  const add = (n: string) => {
    if (!n) return;
    if (kind === 'grocery') addGroceryByName(n);
    // A suggestion goes where it's usually kept, unless a place was chosen
    else addInventoryByName(n, chosen ?? undefined);
    setName('');
    setChosen(null);
    input.current?.focus();
  };

  const q = typed.toLowerCase();
  const known = [...(kind === 'inventory' ? data.inventoryNames : []), ...knownGroceries(data)].map(([n]) => n);
  const suggestions = q
    ? known
        .filter((n, i) => {
          const k = n.toLowerCase();
          return k !== q && k.includes(q) && known.findIndex((x) => x.toLowerCase() === k) === i;
        })
        // Ones starting with it first (a stable sort keeps the rest in order)
        .sort((a, b) => Number(b.toLowerCase().startsWith(q)) - Number(a.toLowerCase().startsWith(q)))
        .slice(0, 6)
    : [];

  return (
    <div className="sheet-pad">
      <SheetHeader kicker="Quick add" title={kind === 'grocery' ? 'Add groceries' : 'Add to the kitchen'} />
      <AddBar
        value={name}
        onChange={setName}
        onSubmit={() => add(typed)}
        inputRef={input}
        placeholder={kind === 'grocery' ? 'What do you need?' : 'What do you have?'}
        autoFocus
      />
      {suggestions.length > 0 && (
        <div className={'chips ' + css.more}>
          {suggestions.map((n) => (
            // (pressing doesn't take focus from the field, so the keyboard stays up for the next one)
            <Chip key={n} on={false} onPointerDown={(e) => e.preventDefault()} onClick={() => add(n)}>
              {n}
            </Chip>
          ))}
        </div>
      )}
      {kind === 'inventory' && (
        <div className={css.more}>
          <div className="label">Kept in</div>
          <div className={'chips ' + css.places}>
            {PLACES.map((p) => (
              <Chip key={p} on={place === p} onPointerDown={(e) => e.preventDefault()} onClick={() => setChosen(p)}>
                {PLACE_EMOJI[p]} {p}
              </Chip>
            ))}
          </div>
        </div>
      )}
      <div className="sheet-actions">
        <button className="btn btn--ghost" onClick={closeSheet}>
          Done
        </button>
        <button className="btn btn--solid" disabled={!typed} onClick={() => add(typed)}>
          Add
        </button>
      </div>
    </div>
  );
}
