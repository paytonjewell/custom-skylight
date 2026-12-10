import { useData } from '../data/store';
import { atTime } from '../lib/dates';
import { fmt } from '../lib/fmt';
import { useNow } from '../lib/clock';
import { Icon } from '../ui/Icon';
import { SheetHeader } from '../ui/headers';
import { ToggleRow } from '../ui/ToggleRow';
import { openSheet } from './ui';
import { useLayout } from './layout';
import { setSleep, useSleepSettings } from './sleep';
import { THEMES, setAutoDark, setThemeChoice, useThemeSettings, type ThemeName } from './theme';
import css from './ThemeSheet.module.css';

export function openThemeSheet(): void {
  openSheet(() => <ThemeSheet />, { cls: 'sheet--wide', compact: true });
}

/** Theme picker: live previews of each theme (theme tokens apply to any element with data-theme) */
function ThemeSheet() {
  const { choice, autoDark } = useThemeSettings();
  const W = useData('weather').weather;
  const now = useNow();
  return (
    <div className="sheet-pad">
      <SheetHeader kicker="Appearance" title="Theme" />
      <div className={css.grid}>
        {(Object.keys(THEMES) as ThemeName[]).map((k) => (
          <button key={k} className={css.card + (k === choice ? ' ' + css.isOn : '')} onClick={() => setThemeChoice(k)}>
            <span className={css.prev} data-theme={k}>
              <span className={css.panel}>
                <span className={css.title} />
                <span className={css.dots}>
                  {[1, 2, 3, 4, 0].map((i) => (
                    <i key={i} style={{ background: `var(--t${i})` }} />
                  ))}
                </span>
                <span className={css.row} />
                <span className={css.row + ' ' + css.rowShort} />
              </span>
            </span>
            <span className={css.name + ' serif'}>
              {THEMES[k].label}
              {k === choice && <Icon name="check" size={18} />}
            </span>
            <span className={css.blurb}>{THEMES[k].blurb}</span>
          </button>
        ))}
      </div>
      <ToggleRow
        className={css.auto + ' surface'}
        icon="moon"
        title="Dark after sunset"
        hint={`Switches to Dark from sunset (${W ? fmt.time(atTime(W.sunset, now)) : '7 PM'}) to sunrise (${W ? fmt.time(atTime(W.sunrise, now)) : '7 AM'})`}
        checked={autoDark}
        onChange={setAutoDark}
      />
      {useLayout() === 'frame' && <SleepSetting />}
    </div>
  );
}

/** Minutes after midnight → "10:00 PM" */
const clockLabel = (m: number) => fmt.time(new Date(2000, 0, 1, Math.floor(m / 60), m % 60));
const STEP = 30;
const nudge = (m: number, d: number) => (m + d * STEP + 1440) % 1440;

/** Sleep hours, saved on this frame (sleep.ts) */
function SleepSetting() {
  const { on, from, to } = useSleepSettings();
  const stepper = (label: string, value: number, key: 'from' | 'to') => (
    <span className={css.time}>
      <small>{label}</small>
      <button aria-label={label + ' earlier'} onClick={() => setSleep({ [key]: nudge(value, -1) })}>
        <Icon name="minus" size={20} />
      </button>
      <b>{clockLabel(value)}</b>
      <button aria-label={label + ' later'} onClick={() => setSleep({ [key]: nudge(value, 1) })}>
        <Icon name="plus" size={20} />
      </button>
    </span>
  );
  return (
    <div className={css.sleep + ' surface'}>
      <ToggleRow
        className={css.auto}
        icon="bed"
        title="Sleep at night"
        hint="When nobody is using the frame, the screen goes dark instead of showing photos. Tap to wake it."
        checked={on}
        onChange={(v) => setSleep({ on: v })}
      />
      {on && (
        <div className={css.times}>
          {stepper('From', from, 'from')}
          {stepper('Until', to, 'to')}
        </div>
      )}
    </div>
  );
}
