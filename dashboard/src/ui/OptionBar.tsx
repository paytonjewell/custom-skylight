// A form's options as a row of pills under its title (the task and event editors), so the form stays
// short. Each pill shows its icon and, once set, its value ("Tomorrow", "8:00 AM"); unset, its name in
// grey ("Remind"). Tapping a pill opens its controls in a panel under the row, one at a time; tapping
// it again (or the panel's close button) folds the panel away. An on/off option toggles in place.
import { useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import type { IconName } from './icons';
import css from './OptionBar.module.css';

export interface Option {
  id: string;
  icon: IconName;
  /** What it is: the pill's text while it's unset, the panel's heading, and read out before the value */
  label: string;
  /** Its value, shown in place of the label once set; null or '' while unset */
  value?: ReactNode;
  /** Something in place of the icon (a calendar's colour) */
  lead?: ReactNode;
  /** Its controls, shown in the panel */
  panel?: ReactNode;
  /** An on/off option: tapping the pill flips it (no panel), and `on` marks it set */
  onToggle?: () => void;
  on?: boolean;
}

export function OptionBar({ options }: { options: (Option | false | null | undefined)[] }) {
  const shown = options.filter((o): o is Option => !!o);
  const [open, setOpen] = useState<string | null>(null);
  /** The panel being shown, kept while it folds away so its content doesn't vanish first */
  const [last, setLast] = useState<string | null>(null);
  const current = shown.find((o) => o.id === (open ?? last));
  const isOpen = !!open && shown.some((o) => o.id === open);

  const tap = (o: Option) => {
    if (o.onToggle) return o.onToggle();
    const next = open === o.id ? null : o.id;
    setOpen(next);
    if (next) setLast(next);
  };

  return (
    <div className={css.bar}>
      <div className={css.pills}>
        {shown.map((o) => {
          const set = o.onToggle ? !!o.on : o.value != null && o.value !== '' && o.value !== false;
          return (
            <button
              key={o.id}
              type="button"
              className={css.pill}
              data-set={set || undefined}
              data-open={open === o.id || undefined}
              aria-expanded={o.onToggle ? undefined : open === o.id}
              aria-pressed={o.onToggle ? set : undefined}
              onClick={() => tap(o)}
            >
              {o.lead ?? <Icon name={o.icon} size={20} />}
              {set && !o.onToggle ? (
                <span className={css.value}>
                  <span className={css.hidden}>{o.label}: </span>
                  {o.value}
                </span>
              ) : (
                <span className={css.value}>{o.label}</span>
              )}
              {o.onToggle && set && <Icon name="check" size={16} className={css.tick} />}
            </button>
          );
        })}
      </div>
      {/* Folds open and shut by its height (grid rows 0fr ↔ 1fr) */}
      <div className={css.fold} data-open={isOpen || undefined} inert={!isOpen}>
        <div className={css.clip}>
          {current?.panel && (
            <div className={css.panel} key={current.id}>
              <div className={css.head}>
                <span className={css.title}>
                  <Icon name={current.icon} size={18} />
                  {current.label}
                </span>
                <button
                  type="button"
                  className={css.close}
                  aria-label={'Close ' + current.label}
                  onClick={() => setOpen(null)}
                >
                  <Icon name="up" size={20} />
                </button>
              </div>
              {current.panel}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
