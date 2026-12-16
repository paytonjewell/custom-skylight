import { useEffect, type RefObject } from 'react';
import { trackDrag } from '../ui/drag';
import { haptic } from './haptics';
import { isLauncher, openApps } from './launcher';
import css from './App.module.css';

/**
 * Phone pull-to-refresh: pulling a screen down from its top reloads the app (fresh data, and the
 * latest version after a deploy). Installed web apps don't get the browser's own pull-to-refresh.
 */
export function usePullToRefresh(
  enabled: boolean,
  container: RefObject<HTMLElement | null>,
  indicator: RefObject<HTMLDivElement | null>,
): void {
  useEffect(() => {
    if (!enabled) return;
    const views = container.current;
    const ind = indicator.current;
    if (!views || !ind) return;

    const PULL = 80; // px of (dampened) pull that triggers a refresh
    /** The touch being followed, until it's known not to be a pull */
    let track: ReturnType<typeof trackDrag> | null = null,
      pull = 0,
      active = false;

    /** The scrolled element the touch is in: it must be at its top for a pull to start */
    const canPullFrom = (el: Element | null): boolean => {
      for (let n = el; n && n !== views; n = n.parentElement) {
        if (n.scrollTop <= 0) continue;
        const overflow = getComputedStyle(n).overflowY;
        if (overflow === 'auto' || overflow === 'scroll') return false;
      }
      return true;
    };
    const show = (d: number) => {
      ind.style.transform = `translateY(${Math.min(d, PULL * 1.4)}px) rotate(${d * 3}deg)`;
      ind.style.opacity = String(Math.min(1, d / PULL));
      ind.classList.toggle(css.isReady, d >= PULL);
    };
    const reset = () => {
      if (active) {
        ind.style.transition = 'transform .2s, opacity .2s';
        show(0);
      }
      track = null;
      pull = 0;
      active = false;
    };

    const onStart = (e: TouchEvent) => {
      reset();
      if (e.touches.length !== 1 || !canPullFrom(e.target as Element)) return;
      const { clientX, clientY } = e.touches[0];
      track = trackDrag(clientX, clientY, e.timeStamp);
    };
    const onMove = (e: TouchEvent) => {
      if (!track) return;
      if (e.touches.length !== 1 || views.querySelector('[data-dragging]')) return reset();
      const { dy, axis } = track.move(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp);
      if (!active) {
        if (!axis) return;
        // Only a downward pull; anything else is left to scrolling and swiping
        if (axis !== 'y' || dy <= 0) {
          track = null;
          return;
        }
        active = true;
        ind.style.transition = '';
      }
      if (e.cancelable) e.preventDefault();
      const was = pull;
      pull = Math.max(0, dy) * 0.5;
      if (was < PULL && pull >= PULL) haptic('tick'); // far enough: letting go now reloads
      show(pull);
    };
    const onEnd = () => {
      if (active && pull >= PULL) {
        // On the home screen a pull searches apps instead
        if (isLauncher()) {
          reset();
          openApps(true);
          return;
        }
        ind.classList.add(css.isLoading);
        location.reload();
        return;
      }
      reset();
    };

    views.addEventListener('touchstart', onStart, { passive: true });
    views.addEventListener('touchmove', onMove, { passive: false });
    views.addEventListener('touchend', onEnd);
    views.addEventListener('touchcancel', reset);
    return () => {
      views.removeEventListener('touchstart', onStart);
      views.removeEventListener('touchmove', onMove);
      views.removeEventListener('touchend', onEnd);
      views.removeEventListener('touchcancel', reset);
      ind.classList.remove(css.isReady, css.isLoading);
      ind.style.removeProperty('transform');
      ind.style.removeProperty('opacity');
      ind.style.removeProperty('transition');
    };
  }, [enabled, container, indicator]);
}
