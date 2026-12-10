// A setting that's on or off: its name and a line about it, with a switch at the end (iOS style). The
// whole row toggles it. The switch is the browser's own checkbox, drawn as .switch (css/components.css),
// so it's reached and toggled by keyboard like any checkbox, and read out as a switch. `className`
// gives the row a look where it sits (a card in a sheet, a tile in the theme sheet).
import type { ReactNode } from 'react';
import { Icon } from './Icon';
import type { IconName } from './icons';
import css from './ToggleRow.module.css';

export function ToggleRow({
  title,
  hint,
  icon,
  checked,
  onChange,
  disabled,
  className,
}: {
  title: ReactNode;
  hint?: ReactNode;
  icon?: IconName;
  checked: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <label className={css.row + (className ? ' ' + className : '')}>
      {icon && <Icon name={icon} size={24} />}
      <span className={css.text}>
        <b>{title}</b>
        {hint && <small>{hint}</small>}
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        className="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.currentTarget.checked)}
      />
    </label>
  );
}
