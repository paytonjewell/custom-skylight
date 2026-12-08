// One person's tasks, opened from their ring on Today: a small Tasks screen for just them. Habits,
// then tasks by part of the day (Anytime first); tap to check off, swipe right to edit, left to
// delete; arrows step to other days; the cog picks which sections show and all / to do / done tasks
// (the same settings as the Tasks screen, saved on this device). Editing a task comes back here.
import { useLayoutEffect, useRef, useState } from 'react';
import { dueOn } from '../../data/tasks';
import { useData } from '../../data/store';
import { person, laneName } from '../../data/select';
import { dayOf } from '../../lib/repeat';
import { useNow } from '../../lib/clock';
import { closeSheet, go, openSheet } from '../../app/ui';
import { Avatar, toneStyle } from '../../ui/people';
import { SCREENS } from '../../app/screens';
import { Icon } from '../../ui/Icon';
import { openTaskSheet } from './TaskSheet';
import { PersonList, SHEET_LIST } from './PersonList';
import { split, useShowSettings } from './settings';
import { ShowSettings } from './TaskSettingsSheet';
import { useTaskDragging, useTaskRows } from './useTaskRows';
import css from './PersonTasksSheet.module.css';

/** `who`: a person id, or 'any' for tasks anyone can do */
export function openPersonTasks(who: string): void {
  openSheet(() => <PersonTasks who={who} />);
}

function PersonTasks({ who }: { who: string }) {
  const data = useData('family', 'people', 'taskChanges', 'taskDone', 'tasks');
  const now = useNow();
  const { sections, show, filtered } = useShowSettings();
  const [settings, setSettings] = useState(false);
  // Always today: this is "what's left for me now" from Today (other days are on the Tasks screen)
  const today = dayOf(now);
  const day = today;
  const back = () => openPersonTasks(who);
  const { rowProps, layer: dragLayer } = useTaskRows(day, today, back);
  // While a task is dragged, empty parts of the day show up as places to drop it. Keep the sheet the
  // size it was (the list scrolls instead): it's centred, so growing would slide it from under the finger.
  const box = useRef<HTMLDivElement>(null);
  const dragging = useTaskDragging();
  /** Its height before the drag (by the time `dragging` is seen, the drop spaces are already in) */
  const settled = useRef(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (!dragging) {
      el.style.height = '';
      settled.current = el.offsetHeight;
    } else el.style.height = settled.current + 'px';
  });

  const items = dueOn(data.tasks, data.taskDone, day, today, data.taskChanges).filter((x) => x.task.who === who);
  const { tasks, done } = split(items, sections, show);
  const p = person(data, who);
  const name = laneName(data, who);
  const left = tasks.length - done;
  const summary = !tasks.length
    ? 'Nothing due today'
    : left
      ? `${left} of ${tasks.length} left today`
      : 'All done today';

  return (
    // data-lane: confetti comes from here when the last task is checked off
    <div className={'sheet-pad ' + css.sheet} style={toneStyle(p)} data-lane={who} ref={box}>
      <header className={css.head}>
        <Avatar p={p} size={48} />
        <span className={css.who}>
          <b>{name}</b>
          <small>{summary}</small>
        </span>
        <button
          className={'icon-btn ' + css.cog + (settings ? ' ' + css.isOn : '')}
          aria-label="What shows"
          aria-expanded={settings}
          onClick={() => setSettings(!settings)}
        >
          <Icon name="settings" size={24} />
          {filtered && !settings && <i className={css.cogDot} />}
        </button>
      </header>
      {settings && (
        <div className={css.settings}>
          <ShowSettings labelClass={css.settingsLabel} />
        </div>
      )}
      <div className={css.scroll}>
        <PersonList
          who={who}
          day={day}
          items={items}
          sections={sections}
          show={show}
          rowProps={rowProps}
          className={SHEET_LIST}
        />
      </div>
      {dragLayer}
      <div className="sheet-actions">
        <button
          className={'btn btn--ghost ' + css.round}
          aria-label="Tasks screen"
          onClick={() => {
            closeSheet();
            go('tasks');
          }}
        >
          <Icon name={SCREENS.tasks.icon} size={26} />
        </button>
        <button
          className={'btn btn--ghost ' + css.round}
          aria-label="New task"
          onClick={() => openTaskSheet(undefined, { who }, back)}
        >
          <Icon name="plus" size={26} />
        </button>
      </div>
    </div>
  );
}
