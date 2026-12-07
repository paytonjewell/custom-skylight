import { useEffect, useEffectEvent, useState } from 'react';
import { go, openSheet, toast } from '../../app/ui';
import { AdminLockedError, api } from '../../data/api';
import { applyFamily, saveProfile } from '../../data/familySync';
import { useData } from '../../data/store';
import type { AdminDevice, AdminInfo, Person, ProfileSettings } from '../../data/types';
import { Icon } from '../../ui/Icon';
import { Avatar, toneStyle } from '../../ui/people';
import { PageHeader, SheetHeader } from '../../ui/headers';
import { slide } from '../../ui/slide';
import { useBackStep } from '../../app/back';
import css from './Admin.module.css';

type View = AdminInfo | 'loading' | 'locked' | 'error';

const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Try again.');

function profileVisibility(person: Person): string {
  if (person.tasks === false) return person.calendar === false ? 'Hidden' : 'Calendar';
  return person.calendar === false ? 'Tasks' : 'Tasks · Calendar';
}

export function Admin({ active }: { active: boolean }) {
  return active ? <AdminPage /> : null;
}

// Back to Today slides Admin away (ui/slide.ts), from its Back button or Android's
const leave = () => slide('back', () => go('home'));

function AdminPage() {
  useBackStep('admin', true, leave);
  const { people } = useData('people');
  const [view, setView] = useState<View>('loading');
  const [busy, setBusy] = useState(false);
  const [pin, setPin] = useState('');
  const [message, setMessage] = useState('');
  const [expiresAt, setExpiresAt] = useState(0);

  function show(info: AdminInfo) {
    applyFamily(info.people);
    setExpiresAt(Date.now() + info.unlockedForMs);
    setView(info);
    setMessage('');
  }

  function showError(error: unknown, fatal = false) {
    if (error instanceof AdminLockedError) setView('locked');
    else if (fatal) setView('error');
    setMessage(error instanceof AdminLockedError ? '' : errorText(error));
  }

  function load(isActive = () => true) {
    void api.admin().then(
      (info) => {
        if (isActive()) show(info);
      },
      (error) => {
        if (isActive()) showError(error, true);
      },
    );
  }

  const loadOnMount = useEffectEvent(load);
  useEffect(() => {
    let active = true;
    loadOnMount(() => active);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!expiresAt) return;
    const timer = setTimeout(() => setView('locked'), Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [expiresAt]);

  function run(action: () => Promise<unknown>) {
    setBusy(true);
    setMessage('');
    void action()
      .catch(showError)
      .finally(() => setBusy(false));
  }

  function unlock() {
    const entered = pin;
    setPin('');
    run(() => api.unlockAdmin(entered).then(show));
  }

  function lock() {
    run(() =>
      api.lockAdmin().then(() => {
        setView('locked');
        setExpiresAt(0);
      }),
    );
  }

  function refresh() {
    setView('loading');
    setMessage('');
    setExpiresAt(0);
    load();
  }

  function confirmForget(device: AdminDevice) {
    openSheet(
      (close) => (
        <div className="sheet-pad">
          <SheetHeader
            kicker="Devices"
            title={device.current ? 'Sign out of this device?' : `Forget ${device.name}?`}
          />
          <p className={css.hint}>
            The device will need the dashboard PIN to sign in again. Its reminders will turn off.
          </p>
          <div className={css.actions}>
            <button type="button" className="btn btn--ghost" onClick={close}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => {
                close();
                forget(device);
              }}
            >
              {device.current ? 'Sign out' : 'Forget device'}
            </button>
          </div>
        </div>
      ),
      { compact: true },
    );
  }

  function forget(device: AdminDevice) {
    run(() =>
      api.forgetDevice(device.id).then(() => {
        if (device.current) {
          location.replace('/');
          return;
        }
        setView((latest) =>
          typeof latest === 'string'
            ? latest
            : { ...latest, devices: latest.devices.filter((d) => d.id !== device.id) },
        );
        toast(`${device.name} signed out`, { icon: 'check' });
      }),
    );
  }

  function edit(person: Person) {
    openSheet(
      (close) => (
        <ProfileEditor
          person={person}
          close={close}
          onLocked={() => {
            close();
            setView('locked');
          }}
        />
      ),
      { compact: true },
    );
  }

  return (
    <div className={css.page} data-scroll-top>
      <PageHeader
        kicker="Household"
        title="Admin"
        onBack={leave}
        backLabel="Today"
        actions={
          typeof view !== 'string' && (
            <button type="button" className="btn btn--ghost" onClick={lock} disabled={busy}>
              Lock Admin
            </button>
          )
        }
      />

      {message && (
        <p role="alert" className={css.error}>
          {message}
        </p>
      )}
      {view === 'loading' && (
        <p className={css.hint} role="status">
          Loading Admin…
        </p>
      )}
      {view === 'error' && (
        <button type="button" className="btn btn--ghost" onClick={refresh}>
          Try again
        </button>
      )}
      {view === 'locked' && (
        <form
          className={'surface ' + css.unlock}
          onSubmit={(event) => {
            event.preventDefault();
            unlock();
          }}
        >
          <label className={css.field}>
            <span>Dashboard PIN</span>
            <input
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              maxLength={64}
              required
              value={pin}
              onChange={(event) => setPin(event.currentTarget.value)}
            />
          </label>
          <button type="submit" className="btn btn--solid" disabled={busy || !pin}>
            {busy ? 'Checking…' : 'Unlock Admin'}
          </button>
        </form>
      )}

      {typeof view !== 'string' && (
        <div className={css.columns}>
          <section aria-labelledby="admin-devices" className={'surface ' + css.panel}>
            <header className={css.sectionHead}>
              <h2 className="serif" id="admin-devices">
                Devices
              </h2>
              <button type="button" className="icon-btn" aria-label="Refresh devices" onClick={refresh} disabled={busy}>
                <Icon name="refresh" size={22} />
              </button>
            </header>
            <ul className={css.rows}>
              {view.devices.map((device) => (
                <li key={device.id} className={css.row}>
                  <div className={css.details}>
                    <b>{device.name}</b>
                    <small>
                      {device.current ? 'This device' : 'Last seen ' + date.format(new Date(device.lastSeen))}
                    </small>
                    <small>Added {date.format(new Date(device.createdAt))}</small>
                  </div>
                  <button
                    type="button"
                    className="btn btn--ghost"
                    disabled={busy}
                    onClick={() => confirmForget(device)}
                    aria-label={device.current ? 'Sign out of this device' : `Forget ${device.name}`}
                  >
                    {device.current ? 'Sign out' : 'Forget'}
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="admin-profiles" className={'surface ' + css.panel}>
            <header className={css.sectionHead}>
              <h2 className="serif" id="admin-profiles">
                Profiles
              </h2>
            </header>
            <ul className={css.rows}>
              {people.map((person) => (
                <li key={person.id} className={css.row}>
                  <Avatar p={person} size={42} />
                  <div className={css.details}>
                    <b>{person.name}</b>
                    <small>{profileVisibility(person)}</small>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Edit ${person.name}`}
                    onClick={() => edit(person)}
                    disabled={busy}
                  >
                    <Icon name="edit" size={22} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}

const TONES = [1, 2, 3, 4, 0];

function ProfileEditor({ person, close, onLocked }: { person: Person; close: () => void; onLocked: () => void }) {
  const [draft, setDraft] = useState<ProfileSettings>({
    name: person.name,
    tone: person.tone,
    tasks: person.tasks !== false,
    calendar: person.calendar !== false,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  return (
    <form
      className="sheet-pad"
      onSubmit={(event) => {
        event.preventDefault();
        if (!draft.name.trim() || saving) return;
        setSaving(true);
        setError('');
        void saveProfile(person.id, draft)
          .then(
            () => {
              close();
              toast('Profile saved', { icon: 'check' });
            },
            (reason: unknown) => {
              if (reason instanceof AdminLockedError) onLocked();
              else setError(errorText(reason));
            },
          )
          .finally(() => setSaving(false));
      }}
    >
      <SheetHeader kicker="Profiles" title="Edit profile" />
      <div className={css.fields}>
        <label className={css.field}>
          <span>Display name</span>
          <input
            value={draft.name}
            maxLength={40}
            required
            disabled={saving}
            onChange={(event) => setDraft({ ...draft, name: event.currentTarget.value })}
          />
        </label>
        <fieldset className={css.palette} disabled={saving}>
          <legend>Theme colour</legend>
          <div className={css.swatches}>
            {TONES.map((tone) => (
              <button
                key={tone}
                type="button"
                className={css.swatch}
                style={toneStyle({ tone })}
                aria-label={tone === 0 ? 'Family colour' : `Theme colour ${tone}`}
                aria-pressed={tone === draft.tone}
                onClick={() => setDraft({ ...draft, tone })}
              >
                {tone === draft.tone && <Icon name="check" size={22} />}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className={css.visibility} disabled={saving}>
          <legend>Show profile in</legend>
          <label>
            <input
              type="checkbox"
              checked={draft.tasks}
              onChange={(event) => setDraft({ ...draft, tasks: event.currentTarget.checked })}
            />{' '}
            Tasks
          </label>
          <label>
            <input
              type="checkbox"
              checked={draft.calendar}
              onChange={(event) => setDraft({ ...draft, calendar: event.currentTarget.checked })}
            />{' '}
            Calendar
          </label>
        </fieldset>
      </div>
      {error && (
        <p role="alert" className={css.error}>
          {error}
        </p>
      )}
      <div className={css.actions}>
        <button type="button" className="btn btn--ghost" onClick={close} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className="btn btn--solid" disabled={!draft.name.trim() || saving}>
          {saving ? 'Saving…' : 'Save profile'}
        </button>
      </div>
    </form>
  );
}
