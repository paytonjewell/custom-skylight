// Animating something out after React has taken it away. React removes an element at once, so a sheet
// or toast would just vanish. This watches a container: when an element it cares about is removed,
// the same (now inert) element is put back where it was, given a leaving class with a CSS animation,
// and removed again when that ends. React has let go of it, so nothing re-renders it: a sheet whose
// task was just deleted can't throw on the way out.
import { useEffect, type RefObject } from 'react';

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** For menus (.menu-pop in css/components.css): the menu, or a layer holding one, shrinks away; a
 *  backdrop next to it just goes */
export const menuLeaving = (el: HTMLElement) =>
  el.classList.contains('menu-pop') || el.querySelector('.menu-pop') ? 'menu-leaving' : null;

/**
 * `leaveClass(el)`: the class that animates `el` out, or null to let it go as it is. Something already
 * put away by a gesture (a toast swiped off, a sheet dragged down) is skipped: give it
 * `data-gone` (or opacity 0) on its way. When something new arrives in the same change (one toast
 * replacing another), the old one just goes, so the two don't pile up.
 */
export function useLeaving(container: RefObject<HTMLElement | null>, leaveClass: (el: HTMLElement) => string | null) {
  useEffect(() => {
    const box = container.current;
    if (!box) return;
    const watch = new MutationObserver((records) => {
      if (reducedMotion()) return;
      const added = records.some((r) => [...r.addedNodes].some((n) => n instanceof HTMLElement && !n.dataset.leaving));
      if (added) return;
      for (const r of records) {
        for (const n of r.removedNodes) {
          if (!(n instanceof HTMLElement) || n.dataset.leaving || n.dataset.gone || n.style.opacity === '0') continue;
          const cls = leaveClass(n);
          if (!cls) continue;
          n.dataset.leaving = '1';
          n.classList.add(cls);
          n.setAttribute('aria-hidden', 'true');
          n.style.pointerEvents = 'none';
          const before = r.nextSibling?.parentNode === r.target ? r.nextSibling : null;
          r.target.insertBefore(n, before);
          const done = () => n.remove();
          n.addEventListener('animationend', (e) => e.target === n && done());
          setTimeout(done, 600); // in case the animation never runs
        }
      }
    });
    watch.observe(box, { childList: true });
    return () => watch.disconnect();
  }, [container, leaveClass]);
}
