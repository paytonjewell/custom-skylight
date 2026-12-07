// Android WebView (106 on the Pastigio frame, 140 on the Apolosign) cancels a touch's pointer events
// once the finger has moved about 8px across a touch-action: none surface: a swipe got a pointermove
// or two, then pointercancel, and sprang back (the photos, toasts). Cancelling the touchmove events
// keeps the pointer events coming. React's touch listeners are passive and can't cancel, so this
// adds one by hand. The pan-y surfaces (Pager, SwipeRow) swiped fine there, fast or slow, so they go
// without it.
import { useState } from 'react';

/**
 * A ref for a swipe surface. `block()` is asked on every touchmove (after the pointermove for the
 * same move, so it sees the swipe's latest decision): true while a touch is down and not yet known
 * to be a scroll, or is a swipe; false once it's a scroll, or when nothing is being tracked. Vertical
 * scrolling inside a sideways swipe surface carries on as before. Only the first render's `block` is
 * kept, so it should read refs, not props or state.
 */
export function useTouchGuard(block: () => boolean) {
  // One listener for the element's life: swapping it mid-touch could let a move through
  const [ref] = useState(() => (el: HTMLElement | null) => {
    if (!el) return;
    const onMove = (e: TouchEvent) => {
      if (e.cancelable && block()) e.preventDefault();
    };
    el.addEventListener('touchmove', onMove, { passive: false });
    return () => el.removeEventListener('touchmove', onMove);
  });
  return ref;
}
