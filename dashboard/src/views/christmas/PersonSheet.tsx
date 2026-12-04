// Someone we buy for: their name, family group (a new group can be made right here) and the events
// they'll be at (an event's tab shows only the people at it). Removing them removes their gifts too,
// with Undo.
import { useState } from 'react';
import { closeSheet, openSheet } from '../../app/ui';
import { addXmas, addXmasPerson, attends, deleteXmasPerson, editXmasPerson } from '../../data/christmas';
import { useData } from '../../data/store';
import type { XmasPerson } from '../../data/types';
import { Icon } from '../../ui/Icon';
import { SheetHeader } from '../../ui/headers';
import css from './ChristmasSheets.module.css';

/** The sheet for a person, or for a new one */
export function openPerson(person?: XmasPerson): void {
  openSheet(() => <PersonForm edit={person} />, { cls: 'sheet--top ' + css.sheet });
}

function PersonForm({ edit }: { edit?: XmasPerson }) {
  const { christmas: c } = useData('christmas');
  const [name, setName] = useState(edit?.name ?? '');
  // A new person goes in the group of whoever was added last, as people tend to be added a family at a time
  const [group, setGroup] = useState(edit ? edit.group : c.people.at(-1)?.group);
  const [newGroup, setNewGroup] = useState<string | null>(null);
  /** The events they'll be at; everyone starts at all of them */
  const [at, setAt] = useState<string[]>(() => c.events.filter((e) => !edit || attends(edit, e.id)).map((e) => e.id));
  const toggleAt = (id: string) =>
    setAt((was) =>
      was.includes(id)
        ? was.length > 1
          ? was.filter((x) => x !== id)
          : was // at one event at least
        : c.events.filter((e) => e.id === id || was.includes(e.id)).map((e) => e.id),
    );
  const [tried, setTried] = useState(false);
  const gifts = edit ? c.gifts.filter((g) => g.person === edit.id).length : 0;

  const save = () => {
    setTried(true);
    if (!name.trim()) return;
    let g = group;
    // A group typed but not added yet still counts
    if (newGroup?.trim()) g = addXmas('groups', newGroup.trim());
    // At every event is kept as "all of them", so events added later include them too (as is at none,
    // left when the only events they were at were deleted)
    const all = at.length === c.events.length || !at.length;
    const fields = { name: name.trim(), group: g, events: all ? undefined : at };
    if (edit) editXmasPerson(edit.id, fields);
    else addXmasPerson(fields);
    closeSheet();
  };
  const addGroup = () => {
    if (!newGroup?.trim()) return setNewGroup(null);
    setGroup(addXmas('groups', newGroup.trim()));
    setNewGroup(null);
  };

  return (
    <div className={'sheet-pad ' + css.form}>
      <SheetHeader kicker="Christmas" title={edit ? edit.name : 'New person'} />
      <input
        className={css.title + (tried && !name.trim() ? ' ' + css.invalid : '')}
        placeholder="Name"
        value={name}
        autoFocus={!edit}
        enterKeyHint="done"
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
        }}
      />

      <div className="label">Family group</div>
      <div className="chips">
        <button className={'chip' + (!group ? ' is-on' : '')} onClick={() => setGroup(undefined)}>
          None
        </button>
        {c.groups.map((g) => (
          <button key={g.id} className={'chip' + (g.id === group ? ' is-on' : '')} onClick={() => setGroup(g.id)}>
            {g.name}
          </button>
        ))}
        {newGroup === null ? (
          <button className="chip chip--ghost" onClick={() => setNewGroup('')}>
            <Icon name="plus" size={18} />
            New group
          </button>
        ) : (
          <input
            className={css.chipInput}
            placeholder="Group name"
            autoFocus
            value={newGroup}
            enterKeyHint="done"
            onChange={(e) => setNewGroup(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addGroup();
              if (e.key === 'Escape') setNewGroup(null);
            }}
            onBlur={addGroup}
          />
        )}
      </div>

      {c.events.length > 1 && (
        <>
          <div className="label">Will be at</div>
          <div className="chips">
            {c.events.map((e) => (
              <button
                key={e.id}
                className={'chip' + (at.includes(e.id) ? ' is-on' : '')}
                aria-pressed={at.includes(e.id)}
                onClick={() => toggleAt(e.id)}
              >
                {at.includes(e.id) && <Icon name="check" size={18} />}
                {e.name}
              </button>
            ))}
          </div>
        </>
      )}

      <div className="sheet-actions">
        {edit && (
          <button
            className={'btn btn--ghost ' + css.delete}
            onClick={() => {
              closeSheet();
              deleteXmasPerson(edit.id);
            }}
          >
            <Icon name="trash" size={20} />
            {gifts ? 'Remove with gifts' : 'Remove'}
          </button>
        )}
        <button className="btn btn--ghost" onClick={closeSheet}>
          Cancel
        </button>
        <button className="btn btn--solid" onClick={save}>
          {edit ? 'Save' : 'Add'}
        </button>
      </div>
    </div>
  );
}
