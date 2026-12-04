// A gift, new or to change: its title and picture, where it's at, and which event it's for (one of the
// events its person will be at). The
// picture comes from a shop's link (the page's own picture), a picture's link, a paste, or (on a phone)
// the files.
import { useState } from 'react';
import { IS_KIOSK } from '../../app/layout';
import { closeSheet, openSheet } from '../../app/ui';
import {
  STATUS_LABEL,
  STATUSES,
  addGift,
  attends,
  deleteGift,
  editGift,
  giftImageUrl,
  setGiftImage,
} from '../../data/christmas';
import { dataStore, useData } from '../../data/store';
import type { Gift, GiftStatus, XmasPerson } from '../../data/types';
import { Icon } from '../../ui/Icon';
import { SheetHeader } from '../../ui/headers';
import { usePicture } from '../../ui/usePicture';
import css from './ChristmasSheets.module.css';

export function openGift(gift: Gift): void {
  openSheet(() => <GiftForm person={gift.person} edit={gift} />, { cls: 'sheet--top ' + css.sheet });
}

/**
 * A new gift for `person`, for the get-together being shown (`event`), else the one their last gift
 * was for
 */
export function openNewGift(person: XmasPerson, event: string): void {
  const c = dataStore.get().christmas;
  const theirs = c.events.filter((e) => attends(person, e.id));
  const last = c.gifts.filter((g) => g.person === person.id && g.event && attends(person, g.event)).at(-1)?.event;
  // Someone at only one event: that one
  const only = theirs.length === 1 ? theirs[0].id : undefined;
  openSheet(() => <GiftForm person={person.id} event={event || last || only} />, {
    cls: 'sheet--top ' + css.sheet,
  });
}

function GiftForm({ person, edit, event: startEvent }: { person: string; edit?: Gift; event?: string }) {
  const { christmas: c } = useData('christmas');
  const who = c.people.find((p) => p.id === person);
  const name = who?.name ?? '';
  const [title, setTitle] = useState(edit?.title ?? '');
  const [status, setStatus] = useState<GiftStatus>(edit?.status ?? 'idea');
  const [event, setEvent] = useState(edit ? edit.event : startEvent);
  const [link, setLink] = useState('');
  const [tried, setTried] = useState(false);
  const pic = usePicture(edit ? giftImageUrl(edit) : null);

  const save = () => {
    setTried(true);
    if (!title.trim() || pic.preparing) return;
    const fields = { title: title.trim(), status };
    let id: string;
    if (edit) {
      id = edit.id;
      editGift(id, { ...fields, event: event ?? null });
    } else id = addGift({ person, ...fields, ...(event ? { event } : {}) }).id;
    if (pic.picture !== undefined) setGiftImage(id, pic.picture);
    closeSheet();
  };
  const getPicture = () => {
    void pic.fromLink(link).then((ok) => {
      if (ok) setLink('');
    });
  };

  return (
    <div className={'sheet-pad ' + css.form}>
      <SheetHeader kicker={name ? `For ${name}` : 'Christmas'} title={edit ? 'Gift' : 'New gift'} />

      <div className={css.top}>
        <span className={css.art}>
          {pic.shown ? <img src={pic.shown} alt="" /> : <Icon name="gift" size={40} />}
          {pic.preparing && <span className={css.artBusy}>…</span>}
        </span>
        <div className={css.topFields}>
          <input
            className={css.title + (tried && !title.trim() ? ' ' + css.invalid : '')}
            placeholder="What’s the gift?"
            value={title}
            autoFocus={!edit}
            enterKeyHint="done"
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') save();
            }}
          />
          <div className={css.linkRow}>
            <Icon name="link" size={20} />
            <input
              type="url"
              inputMode="url"
              placeholder="Paste a shop link for its picture"
              value={link}
              enterKeyHint="go"
              onChange={(e) => setLink(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') getPicture();
              }}
            />
            {link.trim() && (
              <button className="btn btn--solid" disabled={pic.preparing} onClick={getPicture}>
                {pic.preparing ? 'Getting it…' : 'Get picture'}
              </button>
            )}
          </div>
          <div className={css.picActions}>
            {/* Not on the frame, whose WebView can't open a file picker */}
            {!IS_KIOSK && (
              <label className={css.textBtn}>
                <Icon name="photo" size={18} /> {pic.shown ? 'Another picture' : 'Choose a picture'}
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    pic.pick(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
            {pic.shown && (
              <button className={css.textBtn} onClick={pic.clear}>
                Remove picture
              </button>
            )}
            {pic.err && <span className={css.err}>{pic.err}</span>}
          </div>
        </div>
      </div>

      <div className="label">Status</div>
      <div className={css.statuses}>
        {STATUSES.map((s) => (
          <button
            key={s}
            className={css.status + (s === status ? ' ' + css.isOn : '')}
            data-status={s}
            aria-pressed={s === status}
            onClick={() => setStatus(s)}
          >
            <i />
            {STATUS_LABEL[s]}
          </button>
        ))}
      </div>

      {c.events.length > 0 && (
        <>
          <div className="label">Event</div>
          <div className="chips">
            {/* The events they'll be at (and the one it's for already, should they no longer be) */}
            {c.events
              .filter((e) => !who || attends(who, e.id) || e.id === edit?.event)
              .map((e) => (
                <button
                  key={e.id}
                  className={'chip' + (e.id === event ? ' is-on' : '')}
                  // Tapping the chosen one again leaves it without one
                  onClick={() => setEvent(e.id === event ? undefined : e.id)}
                >
                  {e.name}
                </button>
              ))}
          </div>
        </>
      )}

      <div className="sheet-actions">
        {edit && (
          <button
            className={'btn btn--ghost ' + css.delete}
            onClick={() => {
              closeSheet();
              deleteGift(edit.id);
            }}
          >
            <Icon name="trash" size={20} />
            Delete
          </button>
        )}
        <button className="btn btn--ghost" onClick={closeSheet}>
          Cancel
        </button>
        <button className="btn btn--solid" disabled={pic.preparing} onClick={save}>
          {edit ? 'Save' : 'Add gift'}
        </button>
      </div>
    </div>
  );
}
