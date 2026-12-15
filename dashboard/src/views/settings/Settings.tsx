// Settings: the colour theme; on the frame its own settings (ambient mode now, the locked modes, sleep
// hours); on phones, reminders and the app's version; Google Calendar and Admin (behind the PIN) open
// from here. Opened from the cog at the bottom of the rail, or More
// on phones.
import type { ReactNode } from 'react';
import { useBackStep } from '../../app/back';
import { useLayout } from '../../app/layout';
import { setLock } from '../../app/lock';
import { setSleep, useSleepSettings } from '../../app/sleep';
import { THEMES, setAutoDark, setThemeChoice, useThemeSettings, type ThemeName } from '../../app/theme';
import { closeSheet, go, setMode } from '../../app/ui';
import { useData } from '../../data/store';
import { useNow } from '../../lib/clock';
import { atTime } from '../../lib/dates';
import { fmt } from '../../lib/fmt';
import { PageHeader } from '../../ui/headers';
import { Icon } from '../../ui/Icon';
import type { IconName } from '../../ui/icons';
import { slide } from '../../ui/slide';
import { ToggleRow } from '../../ui/ToggleRow';
import { openCalendarSettings } from '../calendar/CalendarSettings';
import { PhoneSettings } from './PhoneSettings';
import css from './Settings.module.css';

export function Settings({ active }: { active: boolean }) {
  return active ? <SettingsPage /> : null;
}

const leave = () => slide(() => go('home'));

function SettingsPage() {
  useBackStep('settings', true, leave);
  const frame = useLayout() === 'frame';
  return (
    <div className={css.page} data-scroll-top>
      <PageHeader title="Settings" onBack={leave} backLabel="Today" />
      <div className={css.columns}>
        <section className={css.panel + ' surface'}>
          <h2 className="serif">Theme</h2>
          <ThemePicker />
        </section>
        <div className={css.stack}>
          {frame && (
            <section className={css.panel + ' surface'}>
              <h2 className="serif">Frame</h2>
              <Row icon="photo" title="Ambient Mode" hint="Start ambient mode now, manually.">
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => {
                    closeSheet();
                    setMode('ambient');
                  }}
                >
                  Start
                </button>
              </Row>
              {/* Locked until the PIN; the lock screen says how to unlock as it starts */}
              <Row icon="baby" title="Leo mode" hint="Photos to swipe through and nothing else. Unlock with the PIN">
                <button type="button" className="btn btn--sm" onClick={() => setLock('leo')}>
                  Start
                </button>
              </Row>
              <Row icon="paw" title="Pet sitter mode" hint="The thank-you picture all day. Unlock with the PIN">
                <button type="button" className="btn btn--sm" onClick={() => setLock('pets')}>
                  Start
                </button>
              </Row>
              <SleepSetting />
            </section>
          )}
          {/* Reminders go to phones, and only the app has a version to update */}
          {!frame && (
            <section className={css.panel + ' surface'}>
              <h2 className="serif">This phone</h2>
              <PhoneSettings />
            </section>
          )}
          <section className={css.panel + ' surface'}>
            <h2 className="serif">Household</h2>
            <Row icon="calendar" title="Google Calendar" hint="Accounts, and which calendars show">
              <button type="button" className="btn btn--sm" onClick={openCalendarSettings}>
                Open
                <Icon name="right" size={18} />
              </button>
            </Row>
            <Row icon="users" title="Admin" hint="Names, colors, and devices">
              <button type="button" className="btn btn--sm" onClick={() => slide(() => go('admin'))}>
                Open
                <Icon name="right" size={18} />
              </button>
            </Row>
          </section>
        </div>
      </div>
    </div>
  );
}

function Row({ icon, title, hint, children }: { icon: IconName; title: string; hint: string; children: ReactNode }) {
  return (
    <div className={css.row}>
      <Icon name={icon} size={24} className={css.rowIcon} />
      <span className={css.rowText}>
        <b>{title}</b>
        <small>{hint}</small>
      </span>
      {children}
    </div>
  );
}

/** Theme picker: live previews of each theme (theme tokens apply to any element with data-theme) */
function ThemePicker() {
  const { choice, autoDark } = useThemeSettings();
  const W = useData('weather').weather;
  const now = useNow();
  return (
    <>
      <div className={css.grid}>
        {(Object.keys(THEMES) as ThemeName[]).map((k) => (
          <button key={k} className={css.card + (k === choice ? ' ' + css.isOn : '')} onClick={() => setThemeChoice(k)}>
            <span className={css.prev} data-theme={k}>
              <span className={css.mini}>
                <span className={css.miniTitle} />
                <span className={css.dots}>
                  {[1, 2, 3, 4, 0].map((i) => (
                    <i key={i} style={{ background: `var(--t${i})` }} />
                  ))}
                </span>
                <span className={css.miniRow} />
                <span className={css.miniRow + ' ' + css.miniShort} />
              </span>
            </span>
            <span className={css.name + ' serif'}>
              {THEMES[k].label}
              {k === choice && <Icon name="check" size={18} />}
            </span>
          </button>
        ))}
      </div>
      <ToggleRow
        className={css.toggle}
        icon="moon"
        title="Dark after sunset"
        hint={`Switches to Dark from sunset (${W ? fmt.time(atTime(W.sunset, now)) : '7 PM'}) to sunrise (${W ? fmt.time(atTime(W.sunrise, now)) : '7 AM'})`}
        checked={autoDark}
        onChange={setAutoDark}
      />
    </>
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
    <>
      <ToggleRow
        className={css.toggle}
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
    </>
  );
}
