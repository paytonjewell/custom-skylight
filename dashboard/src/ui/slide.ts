// Screens within screens slide as in iOS's navigation: going in, the new screen slides in from the
// right over the old one, which drifts left and dims; going back does the reverse. A View Transition
// (css/components.css, "screen slides"): the browser takes a picture of the screen before and after the
// change and animates between the two, while the rail and the tab bar stay put.
import { flushSync } from 'react-dom';

export function slide(dir: 'forward' | 'back', update: () => void): void {
  const html = document.documentElement;
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    update();
    return;
  }
  html.dataset.slide = dir;
  const t = document.startViewTransition(() => flushSync(update));
  t.finished.finally(() => {
    if (html.dataset.slide === dir) delete html.dataset.slide;
  });
}
