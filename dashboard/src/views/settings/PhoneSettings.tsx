// Settings' "This phone" card: reminders on this phone (for task and event reminders alike), and in the
// phone app, its version with a check for a newer build (data/appUpdate.ts).
import { useState } from 'react';
import { IS_APP } from '../../app/device';
import { toast } from '../../app/ui';
import { checkForUpdate, installUpdate, useAppUpdate } from '../../data/appUpdate';
import { pushSupported, testPush, turnOffPush, turnOnPush, usePush } from '../../data/push';
import { person, phonePeople, type PeopleData } from '../../data/select';
import { useData } from '../../data/store';
import { Icon } from '../../ui/Icon';
import { PersonPicker } from '../../ui/PersonPicker';
import css from './PhoneSettings.module.css';
import { FocusLock } from './FocusLock';

export function PhoneSettings() {
  const data = useData('family', 'people');
  return (
    <>
      <PhoneReminders data={data} />
      {IS_APP && <FocusLock data={data} />}
      {IS_APP && <AppVersion />}
    </>
  );
}

/** Turn phone reminders on or off on this device, and say whose phone it is */
function PhoneReminders({ data }: { data: PeopleData }) {
  const on = usePush((s) => s.person);
  /** Who's ticked when reminders are off (who to turn them on for), or while a change is being saved */
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // While on, the ticked person is the push state's, so it follows changes made elsewhere
  const who = on && !(busy && picked) ? on : picked;
  const [error, setError] = useState('');
  const humans = phonePeople(data.people);
  if (!pushSupported) {
    return (
      <div className={css.remind}>
        <div className={css.head}>
          <Icon name="bell" size={24} className={css.icon} />
          <b>Reminders</b>
        </div>
        <p className={css.note}>Reminders go to phones. Open White Lotus HQ on your phone and turn them on here.</p>
      </div>
    );
  }
  /** `ticked`: who shows as ticked meanwhile (and afterwards, if that turns reminders off) */
  const run = (f: () => Promise<void>, done: string, ticked = on) => {
    setPicked(ticked);
    setBusy(true);
    setError('');
    f()
      .then(
        () => {
          toast(done, { icon: 'bell' });
        },
        (e: Error) => setError(e.message || 'Something went wrong'),
      )
      .finally(() => setBusy(false));
  };
  const pick = (id: string) => {
    // Already on: switching person just saves it
    if (!on) setPicked(id);
    else if (id !== on) run(() => turnOnPush(id), `Reminders here are now for ${person(data, id).name}`, id);
  };
  return (
    <div className={css.remind}>
      <div className={css.head}>
        <Icon name="bell" size={24} className={css.icon} />
        <b>Reminders</b>
      </div>
      <p className={css.note}>
        {on ? (
          <>
            On: this phone gets <b>{person(data, on).name}</b>’s task and event reminders.
          </>
        ) : (
          'Whose phone is this? It will only get reminders sent to them.'
        )}
      </p>
      <PersonPicker people={humans} avatarSize={44} selected={who ? [who] : []} onPick={pick} />
      <div className="chips">
        {on ? (
          <>
            <button className="chip" disabled={busy} onClick={() => run(testPush, 'Test sent')}>
              <Icon name="bell" size={18} /> Send a test
            </button>
            <button className="chip" disabled={busy} onClick={() => run(turnOffPush, 'Reminders off on this phone')}>
              Turn off
            </button>
          </>
        ) : (
          <button
            className="chip is-on"
            disabled={busy || !who}
            onClick={() => run(() => turnOnPush(who!), 'Reminders on', who)}
          >
            <Icon name="bell" size={18} /> Turn on reminders
          </button>
        )}
      </div>
      {error && <p className={css.error}>{error}</p>}
    </div>
  );
}

/** The app's version, and Check for updates (or Update, once a newer build is there) */
function AppVersion() {
  const installed = useAppUpdate((s) => s.installed);
  const available = useAppUpdate((s) => s.available);
  const checking = useAppUpdate((s) => s.checking);
  const phase = useAppUpdate((s) => s.phase);
  const progress = useAppUpdate((s) => s.progress);
  const version = installed ? 'Version ' + installed.versionName : 'Version unknown';
  return (
    <div className={css.app}>
      <Icon name="download" size={24} className={css.icon} />
      <span className={css.text}>
        <b>White Lotus HQ app</b>
        <small>
          {phase === 'downloading'
            ? `Downloading ${available?.versionName ?? 'the update'}… ${Math.round(progress * 100)}%`
            : available
              ? `${version}. ${available.versionName} is ready to install.`
              : version}
        </small>
      </span>
      {available ? (
        <button
          type="button"
          className="btn btn--sm btn--solid"
          disabled={phase !== 'idle'}
          onClick={() => void installUpdate()}
        >
          Update
        </button>
      ) : (
        <button type="button" className="btn btn--sm" disabled={checking} onClick={() => void checkForUpdate()}>
          {checking ? 'Checking…' : 'Check for updates'}
        </button>
      )}
    </div>
  );
}
