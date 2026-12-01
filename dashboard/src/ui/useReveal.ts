import { useEffect, useState, type RefObject } from 'react';
import { scrollingBox } from './useHoldReorder';

const FLASH_MS = 1800;

/**
 * Opened at one of its rows (e.g. from search): scrolls the row with `data-id={id}` in `root` to the
 * middle, and gives its id back for a moment so it can be highlighted. Only when it first shows, so
 * give the component a new key to do it again.
 */
export function useReveal(id: string | undefined, root: RefObject<HTMLElement | null>): string | null {
  const [flash, setFlash] = useState(id ?? null);
  useEffect(() => {
    const row = id ? root.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`) : null;
    if (!row?.parentElement) return;
    // Not scrollIntoView: that can also scroll the frame's stage, which overflows its window (useStageFit)
    const box = scrollingBox(row.parentElement);
    const r = row.getBoundingClientRect(),
      b = box.getBoundingClientRect();
    // The stage is scaled to fit the screen; scrolling isn't
    const scale = b.height / box.offsetHeight || 1;
    box.scrollTo({ top: box.scrollTop + (r.top + r.height / 2 - b.top - b.height / 2) / scale, behavior: 'smooth' });
    const t = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(t);
  }, [id, root]);
  return flash;
}
