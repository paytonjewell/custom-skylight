// A sliding highlight for a row of tabs, as in iOS's segmented controls: one "thumb" behind the
// tabs glides to the chosen one instead of the highlight jumping. The tabs stay as they are; the one
// to highlight has `data-on`, and its own background is left to the thumb (see .seg in
// css/components.css and the phone tab bar in App.module.css).
import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * Spread the returned ref on an empty element inside `box` (absolutely positioned, behind the tabs).
 * `key` changes when the chosen tab does (its value). The first placement is instant; after that it
 * glides, to a new tab or with a change of size. Hidden (nothing chosen, or not on screen), it fades.
 */
export function useThumb(box: RefObject<HTMLElement | null>, key: unknown) {
  const thumb = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: placed again whenever the chosen tab changes
  useLayoutEffect(() => {
    const row = box.current,
      el = thumb.current;
    if (!row || !el) return;
    const place = (glide: boolean) => {
      const on = row.querySelector<HTMLElement>('[data-on]');
      if (!on?.offsetWidth) {
        el.style.opacity = '0';
        placed.current = false;
        return;
      }
      el.style.transition = glide && placed.current ? '' : 'none';
      el.style.opacity = '';
      el.style.width = on.offsetWidth + 'px';
      el.style.height = on.offsetHeight + 'px';
      el.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`;
      placed.current = true;
    };
    place(true);
    // Its first call is just the start of watching (it would cut the glide short). After that a
    // change of size follows smoothly: the chosen tab is bolder, so choosing one can widen the row.
    let started = false;
    const resized = new ResizeObserver(() => {
      if (started) place(true);
      started = true;
    });
    resized.observe(row);
    return () => resized.disconnect();
  }, [box, key]);
  return thumb;
}
