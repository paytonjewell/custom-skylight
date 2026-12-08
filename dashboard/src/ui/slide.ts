// Screens within screens (a person's tasks, House, a list, Admin) change with a quick crossfade: a View
// Transition (css/components.css, "screen changes"). The browser takes a picture of the screen before
// and after the change and fades between the two, while the rail and the tab bar stay put.
import { flushSync } from 'react-dom';

export function slide(update: () => void): void {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    update();
    return;
  }
  document.startViewTransition(() => flushSync(update));
}
