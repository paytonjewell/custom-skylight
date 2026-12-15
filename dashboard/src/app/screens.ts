// The screens' names and icons, for the rail, the phone tab bar and search
import type { IconName } from '../ui/icons';

export const SCREENS = {
  home: { label: 'Today', icon: 'home' },
  calendar: { label: 'Calendar', icon: 'calendar' },
  tasks: { label: 'Tasks', icon: 'tasks' },
  lists: { label: 'Lists', icon: 'list' },
  kitchen: { label: 'Kitchen', icon: 'recipe' },
  christmas: { label: 'Christmas', icon: 'gift' },
  news: { label: 'News', icon: 'news' },
  photos: { label: 'Photos', icon: 'photo' },
  settings: { label: 'Settings', icon: 'settings' },
  admin: { label: 'Admin', icon: 'users' },
} satisfies Record<string, { label: string; icon: IconName }>;

export type ViewName = keyof typeof SCREENS;
export const VIEWS = Object.keys(SCREENS) as ViewName[];
/** The rail's screens; Settings has the cog at its foot, and Admin opens from Settings */
export const NAV_VIEWS = VIEWS.filter((view) => view !== 'admin' && view !== 'settings');

export function isView(value: string): value is ViewName {
  return Object.hasOwn(SCREENS, value);
}
