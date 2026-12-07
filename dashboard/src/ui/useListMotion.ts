// Rows that come and go smoothly, as in iOS lists: a row that's removed (deleted, moved to tomorrow,
// checked off a grocery list) fades away while the rows below glide up into its place, and a new row
// opens up into place while the rows below glide down. Without this, rows vanish and appear at once
// and everything under them jumps.
//
// It watches a list's DOM, not React: any element with `data-id` inside the root is an item (a row, or
// a group of rows, such as a part of the day). It keeps where each item sits; when items are added or
// removed it plays the change with the Web Animations API, so it never touches styles that React or
// the drag code set. A removed item is put back for a moment as an inert copy where it was (React has
// already let go of it) and fades out. Reordering is left alone: useHoldReorder animates its drags.
import { useEffect, type RefObject } from 'react';

const GLIDE = { duration: 320, easing: 'cubic-bezier(.2, .8, .2, 1)' };
/** More changes than this at once is a new page (another day, a filter), not an edit: no animation */
const MAX_CHANGES = 3;
/** Just after a drag, its own animation is still settling */
const AFTER_DRAG_MS = 450;

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function useListMotion(root: RefObject<HTMLElement | null>) {
  useEffect(() => (root.current ? watchList(root.current) : undefined), [root]);
}

/** Starts watching `box`; returns the function that stops. (A plain function, so React Compiler leaves
 * its DOM work alone.) */
function watchList(box: HTMLElement): () => void {
  // Ghosts are placed against the root
  if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
  let spots = new Map<HTMLElement, Spot>();
  let dragEnded = 0;

  /** Where `el` sits in the root's content (layout px; transforms and scrolling don't count) */
  const spotOf = (el: HTMLElement): Spot | null => {
    let x = 0,
      y = 0;
    let at: HTMLElement | null = el;
    while (at && at !== box) {
      x += at.offsetLeft;
      y += at.offsetTop;
      const up = at.offsetParent as HTMLElement | null;
      // Not laid out against the root (hidden, or the root isn't positioned): can't place it
      if (!up || (up !== box && !box.contains(up))) return null;
      at = up;
    }
    return { x, y, w: el.offsetWidth, h: el.offsetHeight };
  };
  const items = () => [...box.querySelectorAll<HTMLElement>('[data-id]')].filter((el) => !el.dataset.leaving);
  const measure = () => {
    const next = new Map<HTMLElement, Spot>();
    for (const el of items()) {
      const s = spotOf(el);
      if (s) next.set(el, s);
    }
    return next;
  };
  /** The item an item sits in (a row's group), if any */
  const parentItem = (el: HTMLElement) => el.parentElement?.closest<HTMLElement>('[data-id]') ?? null;
  /** The outermost items in a removed or added subtree (an item inside one goes with it) */
  const topItems = (n: Node) => {
    if (!(n instanceof HTMLElement) || n.dataset.leaving) return [];
    if (n.dataset.id) return [n];
    return [...n.querySelectorAll<HTMLElement>('[data-id]')].filter((el) => {
      const p = parentItem(el);
      return !p || !n.contains(p);
    });
  };

  const ghost = (el: HTMLElement, s: Spot) => {
    el.dataset.leaving = '1';
    el.setAttribute('aria-hidden', 'true');
    Object.assign(el.style, {
      position: 'absolute',
      left: s.x + 'px',
      top: s.y + 'px',
      width: s.w + 'px',
      height: s.h + 'px',
      margin: '0',
      pointerEvents: 'none',
      zIndex: '0',
    });
    // First, so the rows gliding up over its place are drawn above it
    box.insertBefore(el, box.firstChild);
    const out = el.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.96)' }], {
      duration: 200,
      easing: 'ease-in',
      fill: 'forwards',
    });
    out.onfinish = () => el.remove();
    setTimeout(() => el.remove(), 600);
  };

  const watch = new MutationObserver((records) => {
    const removed: HTMLElement[] = [];
    const added: HTMLElement[] = [];
    for (const r of records) {
      for (const n of r.removedNodes) removed.push(...topItems(n));
      for (const n of r.addedNodes) added.push(...topItems(n));
    }
    const before = spots;
    const now = measure();
    spots = now;
    if (!removed.length && !added.length) return; // a reorder, or something that isn't an item
    const dragging = document.documentElement.hasAttribute('data-dragging');
    if (dragging || Date.now() - dragEnded < AFTER_DRAG_MS || reducedMotion()) return;
    // The same row taken out of one place and put in another (moved to another part of the day)
    const addedIds = new Set(added.map((el) => el.dataset.id));
    const gone = removed.filter((el) => !addedIds.has(el.dataset.id) && !el.isConnected);
    const fresh = added.filter((el) => !removed.some((r) => r.dataset.id === el.dataset.id));
    if (gone.length + fresh.length > MAX_CHANGES) return;

    // Everything that stayed (or moved) glides from where it was. An item inside another that moved
    // only plays its own share of the move, or it would go twice as far.
    const wasOf = (el: HTMLElement) =>
      before.get(el) ?? before.get(removed.find((r) => r.dataset.id === el.dataset.id) as HTMLElement);
    for (const [el, s] of now) {
      if (fresh.includes(el)) continue;
      const was = wasOf(el);
      if (!was?.w) continue; // not known, or measured while its screen was hidden
      let dx = was.x - s.x,
        dy = was.y - s.y;
      const p = parentItem(el);
      const pWas = p && wasOf(p),
        pNow = p && now.get(p);
      if (pWas && pNow) {
        dx -= pWas.x - pNow.x;
        dy -= pWas.y - pNow.y;
      }
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], GLIDE);
    }
    // New ones open up into place
    for (const el of fresh) {
      el.animate(
        [
          { opacity: 0, transform: 'scale(.96)' },
          { opacity: 1, transform: 'none' },
        ],
        {
          ...GLIDE,
          duration: 280,
        },
      );
    }
    for (const el of gone) {
      const s = before.get(el);
      if (s) ghost(el, s);
    }
  });
  // A class or text changing (a row checked off, renamed) can move rows without any coming or
  // going: that only refreshes the spots, so the next change starts from where things really are
  watch.observe(box, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class'],
    characterData: true,
  });

  // The root itself changing size (the screen shown again, the window turning) does the same
  const resized = new ResizeObserver(() => {
    spots = measure();
  });
  resized.observe(box);
  // A drag ending: its own animation settles first
  const drags = new MutationObserver(() => {
    if (!document.documentElement.hasAttribute('data-dragging')) dragEnded = Date.now();
  });
  drags.observe(document.documentElement, { attributes: true, attributeFilter: ['data-dragging'] });

  spots = measure();
  return () => {
    watch.disconnect();
    resized.disconnect();
    drags.disconnect();
  };
}
