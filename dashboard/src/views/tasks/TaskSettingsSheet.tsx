// The Tasks settings sheet (the cog): which people and sections show, all tasks or only those to do
// or done (all saved on this device). Reminders on this phone are in Settings (it links there).
import { Chip } from '../../ui/Chip';
import type { PeopleData } from '../../data/select';
import { useStore } from '../../lib/store';
import { closeSheet, go } from '../../app/ui';
import { Icon } from '../../ui/Icon';
import { SheetHeader } from '../../ui/headers';
import { PersonPicker } from '../../ui/PersonPicker';
import {
  CHORE_VIEWS,
  choreView,
  DONE_VIEWS,
  HABIT_VIEWS,
  SECTIONS,
  doneView,
  habitView,
  lanesOf,
  peopleFilter,
  sectionFilter,
  setChoreView,
  setDoneView,
  setHabitView,
  showing,
  taskPickerPeople,
  toggleIn,
} from './settings';
import css from './TaskSettingsSheet.module.css';

export function SettingsSheet({ data }: { data: PeopleData }) {
  const people = useStore(peopleFilter.store, (s) => s);
  const sections = useStore(sectionFilter.store, (s) => s);
  const show = useStore(doneView, (s) => s);
  const onPeople = people ?? lanesOf(data);
  return (
    <div className="sheet-pad">
      <SheetHeader kicker="Tasks" title="Settings" />
      <div className={'label ' + css.sheetLabel}>People</div>
      <PersonPicker
        {...taskPickerPeople(data)}
        everyone={data.family}
        everyoneLabel="Anyone"
        selected={onPeople.map((id) => (id === 'any' ? 'family' : id))}
        onPick={(id) => toggleIn(peopleFilter, people, lanesOf(data), id === 'family' ? 'any' : id)}
      />
      <ShowSettings />
      <div className={'label ' + css.sheetLabel}>Reminders on this phone</div>
      {/* Moved to Settings: they're for events too */}
      <div className="chips">
        <button
          className="chip"
          onClick={() => {
            closeSheet();
            go('settings');
          }}
        >
          <Icon name="settings" size={18} /> In Settings
        </button>
      </div>
      <div className="sheet-actions">
        <button
          className="btn btn--ghost"
          disabled={!people && !sections && show === 'all'}
          onClick={() => {
            peopleFilter.set(null);
            sectionFilter.set(null);
            setDoneView('all');
          }}
        >
          Reset
        </button>
      </div>
    </div>
  );
}

/** Which sections show, and all tasks, only those to do, or only done ones. Saved on this device, for the Tasks screen and the sheets on Today. */
export function ShowSettings({ labelClass = css.sheetLabel }: { labelClass?: string }) {
  const sections = useStore(sectionFilter.store, (s) => s);
  const show = useStore(doneView, (s) => s);
  const chores = useStore(choreView, (s) => s);
  const habits = useStore(habitView, (s) => s);
  return (
    <>
      <div className={'label ' + labelClass}>Sections</div>
      <div className="chips">
        {SECTIONS.map(([id, label]) => (
          <Chip
            key={id}
            on={showing(sections, id)}
            onClick={() =>
              toggleIn(
                sectionFilter,
                sections,
                SECTIONS.map(([s]) => s),
                id,
              )
            }
          >
            {showing(sections, id) && <Icon name="check" size={18} />}
            {label}
          </Chip>
        ))}
      </div>
      <div className={'label ' + labelClass}>Show</div>
      <div className="chips">
        {DONE_VIEWS.map(([v, label]) => (
          <Chip key={v} on={show === v} onClick={() => setDoneView(v)}>
            {label}
          </Chip>
        ))}
      </div>
      <div className={'label ' + labelClass}>Chores</div>
      <div className="chips">
        {CHORE_VIEWS.map(([v, label]) => (
          <Chip key={v} on={chores === v} onClick={() => setChoreView(v)}>
            {label}
          </Chip>
        ))}
      </div>
      <div className={'label ' + labelClass}>Habits</div>
      <div className="chips">
        {HABIT_VIEWS.map(([v, label]) => (
          <Chip key={v} on={habits === v} onClick={() => setHabitView(v)}>
            {label}
          </Chip>
        ))}
      </div>
    </>
  );
}
