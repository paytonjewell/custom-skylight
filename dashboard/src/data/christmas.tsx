// Christmas planning: keeps the people, groups, events and gifts in step with the Worker
// (worker/christmas.ts; see createSync in src/data/sync.ts), and the changes made on the Christmas
// screen, each shown at once and saved in the background.
import { toast } from '../app/ui';
import { api } from './api';
import { dataStore, newId } from './store';
import { createSync } from './sync';
import type { Christmas, Gift, GiftStatus, XmasPerson } from './types';

const sync = createSync({
  load: api.christmas,
  apply: (christmas) => dataStore.set((d) => ({ ...d, christmas })),
  failMessage: 'Couldn’t save a Christmas change',
  keep: 'christmas.last',
  valid: (c) => Array.isArray(c?.gifts) && Array.isArray(c.people),
  refreshMs: 30 * 60 * 1000,
});
const save = sync.save;
export const useChristmasStatus = sync.useStatus;
export const startChristmasSync = () => sync.start();

/** The statuses in order, and what each is called */
export const STATUSES: readonly GiftStatus[] = ['idea', 'ordered', 'received', 'wrapped'];
export const STATUS_LABEL: Record<GiftStatus, string> = {
  idea: 'To buy',
  ordered: 'Ordered',
  received: 'Received',
  wrapped: 'Wrapped',
};
/** The status after this one (wrapped goes back round to to buy) */
export const nextStatus = (s: GiftStatus): GiftStatus => STATUSES[(STATUSES.indexOf(s) + 1) % STATUSES.length];

/** Where a gift's picture is served */
export const giftImageUrl = (g: Pick<Gift, 'id' | 'image'>) => (g.image ? `/media/gifts/${g.id}/${g.image}` : null);

const change = (f: (c: Christmas) => Christmas) => dataStore.set((d) => ({ ...d, christmas: f(d.christmas) }));

// ---------------------------------------------------------------- events and groups

export function addXmas(kind: 'events' | 'groups', name: string): string {
  const id = newId();
  change((c) => ({ ...c, [kind]: [...c[kind], { id, name }] }));
  save(() => api.addXmas(kind, { id, name }));
  return id;
}

export function renameXmas(kind: 'events' | 'groups', id: string, name: string): void {
  change((c) => ({ ...c, [kind]: c[kind].map((x) => (x.id === id ? { ...x, name } : x)) }));
  save(() => api.renameXmas(kind, id, name));
}

/** An event's gifts (or a group's people) stay, without one; and nobody is at a deleted event */
export function deleteXmas(kind: 'events' | 'groups', id: string): void {
  change((c) => ({
    ...c,
    [kind]: c[kind].filter((x) => x.id !== id),
    gifts: kind === 'events' ? c.gifts.map((g) => (g.event === id ? without(g, 'event') : g)) : c.gifts,
    people: c.people.map((p) =>
      kind === 'groups' && p.group === id
        ? without(p, 'group')
        : kind === 'events' && p.events?.includes(id)
          ? { ...p, events: p.events.filter((e) => e !== id) }
          : p,
    ),
  }));
  save(() => api.deleteXmas(kind, id));
}

function without<T extends object, K extends keyof T>(x: T, key: K): Omit<T, K> {
  const { [key]: _gone, ...rest } = x;
  return rest;
}

// ---------------------------------------------------------------- people

/** Whether someone will be at an event (people with no list are at all of them) */
export const attends = (p: XmasPerson, event: string) => !p.events || p.events.includes(event);

/** A person's name, group and events (undefined: all of them) */
type PersonFields = Omit<XmasPerson, 'id'>;
const personOf = (id: string, { name, group, events }: PersonFields): XmasPerson => ({
  id,
  name,
  ...(group ? { group } : {}),
  ...(events ? { events } : {}),
});

export function addXmasPerson(fields: PersonFields): string {
  const p = personOf(newId(), fields);
  change((c) => ({ ...c, people: [...c.people, p] }));
  save(() => api.addXmasPerson(p));
  return p.id;
}

export function editXmasPerson(id: string, fields: PersonFields): void {
  change((c) => ({ ...c, people: c.people.map((p) => (p.id === id ? personOf(id, fields) : p)) }));
  save(() => api.editXmasPerson(id, { name: fields.name, group: fields.group ?? null, events: fields.events ?? null }));
}

/** Deleted with their gifts; Undo brings everything back (pictures too) */
export function deleteXmasPerson(id: string): void {
  const before = dataStore.get().christmas;
  const person = before.people.find((p) => p.id === id);
  if (!person) return;
  const gifts = before.gifts.filter((g) => g.person === id);
  change((c) => ({ ...c, people: c.people.filter((p) => p.id !== id), gifts: c.gifts.filter((g) => g.person !== id) }));
  save(() => api.deleteXmasPerson(id));
  toast(
    <>
      Removed <b>{person.name}</b>
    </>,
    {
      icon: 'trash',
      undo: () => {
        // Back where they were, gifts and all
        change((c) => ({
          ...c,
          people: insertBack(c.people, person, before.people),
          gifts: [...c.gifts, ...gifts],
        }));
        save(() => api.addXmasPerson({ ...person, gifts: gifts.map((g) => without(g, 'person')) }));
      },
    },
  );
}

/** `x` put back in `list` at the place it had in `was` (after whatever came before it there) */
function insertBack<T extends { id: string }>(list: T[], x: T, was: T[]): T[] {
  const prev = was
    .slice(
      0,
      was.findIndex((y) => y.id === x.id),
    )
    .map((y) => y.id);
  let at = 0;
  list.forEach((y, i) => {
    if (prev.includes(y.id)) at = i + 1;
  });
  return [...list.slice(0, at), x, ...list.slice(at)];
}

/**
 * A new order for the events or groups, or for some of the people (one family group) or gifts (one
 * person's, for one event): they swap among the places they had, and everything else stays put
 */
export function reorderXmas(kind: 'events' | 'groups' | 'people' | 'gifts', ids: string[]): void {
  change((c) => {
    const list: { id: string }[] = c[kind];
    const moved = new Set(ids);
    const byId = new Map(list.map((x) => [x.id, x]));
    const next = ids.flatMap((id) => byId.get(id) ?? []);
    let i = 0;
    return { ...c, [kind]: list.map((x) => (moved.has(x.id) ? (next[i++] ?? x) : x)) };
  });
  save(() => api.orderXmas(kind, ids));
}

// ---------------------------------------------------------------- gifts

export function addGift(g: Omit<Gift, 'id'>): Gift {
  const gift: Gift = { id: newId(), ...g };
  change((c) => ({ ...c, gifts: [...c.gifts, gift] }));
  save(() => api.addGift(gift));
  return gift;
}

/** An edit from the gift sheet: title, status, event or who it's for */
export function editGift(
  id: string,
  p: Partial<Pick<Gift, 'title' | 'status' | 'person'>> & { event?: string | null },
) {
  change((c) => ({
    ...c,
    gifts: c.gifts.map((g) => {
      if (g.id !== id) return g;
      const { event, ...rest } = p;
      const next = { ...g, ...rest };
      if (event === undefined) return next;
      return event ? { ...next, event } : without(next, 'event');
    }),
  }));
  save(() => api.editGift(id, p));
}

export const setGiftStatus = (id: string, status: GiftStatus) => editGift(id, { status });

export function deleteGift(id: string): void {
  const before = dataStore.get().christmas.gifts;
  const gift = before.find((g) => g.id === id);
  if (!gift) return;
  change((c) => ({ ...c, gifts: c.gifts.filter((g) => g.id !== id) }));
  save(() => api.deleteGift(id));
  toast(
    <>
      Deleted <b>{gift.title}</b>
    </>,
    {
      icon: 'trash',
      undo: () => {
        change((c) => ({ ...c, gifts: insertBack(c.gifts, gift, before) }));
        save(() => api.addGift(gift));
      },
    },
  );
}

/**
 * A gift's picture from the sheet: a resized image to upload, or null for none. Saved after earlier
 * changes, so a new gift is on the server first; the picture shows once it's uploaded.
 */
export function setGiftImage(id: string, image: Blob | null): void {
  const setImage = (v: string | null) =>
    change((c) => ({
      ...c,
      gifts: c.gifts.map((g) => (g.id !== id ? g : v ? { ...g, image: v } : without(g, 'image'))),
    }));
  if (!image) {
    setImage(null);
    save(() => api.clearGiftImage(id));
    return;
  }
  save(async () => {
    const { image: version } = await api.setGiftImage(id, image);
    setImage(version);
  });
}
