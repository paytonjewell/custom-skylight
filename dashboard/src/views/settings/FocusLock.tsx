// Settings' focus lock card, in the phone app only: whose must-do tasks lock this phone, and which
// apps they lock (android/.../GatePlugin.java).
import { registerPlugin } from '@capacitor/core';
import { useEffect, useState } from 'react';
import { toast } from '../../app/ui';
import { phonePeople, type PeopleData } from '../../data/select';
import { fmt } from '../../lib/fmt';
import { Icon } from '../../ui/Icon';
import { PersonPicker } from '../../ui/PersonPicker';
import css from './PhoneSettings.module.css';

interface Status {
  person: string;
  apps: number;
  /** Turned on in Android's accessibility settings */
  allowed: boolean;
}

// Never resolve a promise with the plugin itself: it answers to `then` too (see src/data/push.ts)
const lock = registerPlugin<{
  status(): Promise<Status>;
  setPerson(o: { person: string }): Promise<Status>;
  pickApps(): Promise<Status>;
  openSettings(): Promise<void>;
  emergency(): Promise<{ opensAt: number }>;
}>('FocusLock');

export function FocusLock({ data }: { data: PeopleData }) {
  /** null: not known yet, or an app build from before the focus lock */
  const [status, setStatus] = useState<Status | null>(null);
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
          <button className="chip" onClick={() => void lock.pickApps().then(setStatus)}>
            Blocked apps: {status.apps}
          </button>
          <button className={status.allowed ? 'chip' : 'chip is-on'} onClick={() => void lock.openSettings()}>
            {status.allowed ? 'Android permission: on' : 'Turn on in Android settings'}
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
