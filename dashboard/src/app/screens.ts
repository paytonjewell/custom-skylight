// The screens' names and icons, for the rail, the phone tab bar and search
import type { IconName } from '../ui/icons';
import type { ViewName } from './ui';

export const SCREENS: Record<ViewName, { label: string; icon: IconName }> = {
  home: { label: 'Today', icon: 'home' },
  calendar: { label: 'Calendar', icon: 'calendar' },
  tasks: { label: 'Tasks', icon: 'tasks' },
  lists: { label: 'Lists', icon: 'list' },
  kitchen: { label: 'Kitchen', icon: 'recipe' },
  christmas: { label: 'Christmas', icon: 'gift' },
  news: { label: 'News', icon: 'news' },
  photos: { label: 'Photos', icon: 'photo' },
};
