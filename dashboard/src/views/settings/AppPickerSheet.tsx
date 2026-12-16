// Which apps the focus lock blocks: search, tick, save. The ones already blocked show first.
import { useState } from 'react';
import { closeSheet, openSheet } from '../../app/ui';
import { Icon } from '../../ui/Icon';
import { Tick } from '../../ui/Tick';
import css from './AppPickerSheet.module.css';
import { lock, type LockStatus, type PhoneApp } from './focusLockPlugin';

/** Rejects on an app build from before the picker */
export async function openAppPicker(onSaved: (s: LockStatus) => void): Promise<void> {
  const { apps, blocked } = await lock.listApps();
  const on = new Set(blocked);
  // Sorted once, as it opens: rows mustn't jump away from the finger as they're ticked
  const sorted = apps.sort((a, b) => Number(on.has(b.id)) - Number(on.has(a.id)) || a.name.localeCompare(b.name));
  openSheet(() => <AppPicker apps={sorted} blocked={blocked} onSaved={onSaved} />);
}

function AppPicker({
  apps,
  blocked,
  onSaved,
}: {
  apps: PhoneApp[];
  blocked: string[];
  onSaved: (s: LockStatus) => void;
}) {
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState(() => new Set(blocked));
  const shown = apps.filter((a) => a.name.toLowerCase().includes(query.trim().toLowerCase()));
  const toggle = (id: string) => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  };
  const save = () => {
    void lock.setApps({ apps: [...picked] }).then(onSaved);
    closeSheet();
  };
  return (
    <div className="sheet-pad">
      <div className="label">Focus lock</div>
      <h2 className="sheet-h serif">Apps to block</h2>
      <label className={css.search}>
        <Icon name="search" size={20} />
        <input
          type="search"
          value={query}
          placeholder="Search apps"
          aria-label="Search apps"
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className={css.list}>
        {shown.map((a) => (
          <button key={a.id} className={css.row} aria-pressed={picked.has(a.id)} onClick={() => toggle(a.id)}>
            <img src={a.icon} alt="" />
            <span>{a.name}</span>
            <Tick on={picked.has(a.id)} square />
          </button>
        ))}
        {!shown.length && <p className={css.none}>No apps match.</p>}
      </div>
      <div className={'sheet-actions ' + css.actions}>
        <button className="btn btn--ghost" onClick={closeSheet}>
          Cancel
        </button>
        <button className="btn btn--solid" onClick={save}>
          Block {picked.size} {picked.size === 1 ? 'app' : 'apps'}
        </button>
      </div>
    </div>
  );
}
