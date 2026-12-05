// Who the dashboard is for: the Worker's FAMILY setting (worker/home.ts). Loaded at start and kept on
// the device, so a reload shows the right people straight away.
import { api } from './api';
import { dataStore } from './store';
import { store } from '../lib/store';
import { FAMILY_KEY } from './initial';
import type { Person, ProfileSettings } from './types';
import { calendarPeople } from './select';
import { withEvents } from './calendar';
import { createSync } from './sync';

/**
 * ALL: everyone on the calendar ("everyone" events, Anyone's tasks), so not tasks-only profiles.
 * Events are rebuilt too: they take their people from the family, and on a new device the calendar
 * can load before the family does.
 */
export function applyFamily(people: Person[]): void {
  dataStore.set((d) => withEvents({ ...d, people, ALL: calendarPeople(people).map((p) => p.id) }));
  store(FAMILY_KEY, JSON.stringify(people));
}

const sync = createSync({ load: api.family, apply: applyFamily, refreshMs: 30 * 60 * 1000 });
export const startFamilySync = () => sync.start();

export async function saveProfile(id: string, settings: ProfileSettings): Promise<void> {
  await sync.track(api.saveProfile(id, settings).then(applyFamily));
}
