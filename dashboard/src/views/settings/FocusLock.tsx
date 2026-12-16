// Settings' focus lock card, in the phone app only: whose must-do tasks lock this phone, and which
// apps they lock (android/.../GatePlugin.java).
import { useEffect, useState } from 'react';
import { openHomeSettings } from '../../app/launcher';
import { toast } from '../../app/ui';
import { phonePeople, type PeopleData } from '../../data/select';
import { fmt } from '../../lib/fmt';
import { Icon } from '../../ui/Icon';
import { PersonPicker } from '../../ui/PersonPicker';
import css from './PhoneSettings.module.css';
import { openAppPicker } from './AppPickerSheet';
import { lock, type LockStatus } from './focusLockPlugin';

export function FocusLock({ data }: { data: PeopleData }) {
  /** null: not known yet, or an app build from before the focus lock */
  const [status, setStatus] = useState<LockStatus | null>(null);
  useEffect(() => {
    const read = () => void lock.status().then(setStatus, () => {});
    read();
    // Coming back from Android's settings
    document.addEventListener('visibilitychange', read);
    return () => document.removeEventListener('visibilitychange', read);
  }, []);
  if (!status) return null;
  return (
    <div className={css.remind}>
      <div className={css.head}>
        <Icon name="bolt" size={24} className={css.icon} />
        <b>Focus lock</b>
      </div>
      <p className={css.note}>
        Blocks chosen apps until your “Must do” tasks are done. Pick whose tasks lock this phone.
      </p>
      <PersonPicker
        people={phonePeople(data.people)}
        avatarSize={44}
        selected={status.person ? [status.person] : []}
        onPick={(id) => void lock.setPerson({ person: id === status.person ? '' : id }).then(setStatus)}
      />
      {status.person && (
        <div className="chips">
          <button
            className="chip"
            onClick={() => void openAppPicker(setStatus).catch(() => toast('Update the phone app to choose apps'))}
          >
            Blocked apps: {status.apps}
          </button>
          <button className={status.allowed ? 'chip' : 'chip is-on'} onClick={() => void lock.openSettings()}>
            {status.allowed ? 'Android permission: on' : 'Turn on in Android settings'}
          </button>
          <button
            className="chip"
            onClick={() => void openHomeSettings().catch(() => toast('Update the phone app first'))}
          >
            Home screen app
          </button>
          <button
            className="chip"
            onClick={() =>
              void lock
                .emergency()
                .then(({ opensAt }) => toast(`Unlocks at ${fmt.time(new Date(opensAt))} for 15 minutes`))
            }
          >
            Emergency unlock
          </button>
        </div>
      )}
    </div>
  );
}
