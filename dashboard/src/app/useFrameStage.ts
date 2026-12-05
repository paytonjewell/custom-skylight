import { useEffect, useLayoutEffect, type RefObject } from 'react';
import { now as clockNow } from '../lib/clock';
import { viewportSize } from './layout';
import { lock } from './lock';
import { isSleepTime, setBacklight } from './sleep';
import { closeSheet, idleTick, resetIdle, setMode, ui, useUI } from './ui';

export function useFrameStage(stage: RefObject<HTMLDivElement | null>, phone: boolean): void {
  useStageFit(stage, phone);
  useIdle(phone);
}

/**
 * Designed at 1280×800. Screens wider than 16:10 (e.g. 1920×1080 frames) widen the stage to their
 * aspect instead of pillarboxing; narrower screens letterbox.
 */
function useStageFit(ref: RefObject<HTMLDivElement | null>, phone: boolean) {
  useLayoutEffect(() => {
    // The phone layout fills the screen as is (see .stage in App.module.css)
    if (phone) {
      ref.current?.style.removeProperty('--stage-w');
      ref.current?.style.removeProperty('transform');
      return;
    }
    const STAGE_H = 800,
      STAGE_MIN_W = 1280;
    const fitStage = () => {
      const el = ref.current;
      if (!el) return;
      // The visible area, not innerWidth/innerHeight: those follow the layout viewport, which grows
      // to fit content that overflows it. The stage itself overflows before its scale applies, so
      // the Skylight Calendar 2 (WebView 124, 1280×720) reported 1315×740 and the stage spilled off
      // both edges. In local dev, the frame-sized preview box (layout.ts).
      const { w: vw, h: vh } = viewportSize();
      const w = Math.max(STAGE_MIN_W, Math.round((STAGE_H * vw) / vh));
      el.style.setProperty('--stage-w', w + 'px');
      const s = Math.min(vw / w, vh / STAGE_H);
      el.style.transform = Math.abs(s - 1) < 0.01 ? '' : `scale(${s})`;
    };
    fitStage();
    window.addEventListener('resize', fitStage);
    return () => window.removeEventListener('resize', fitStage);
  }, [ref, phone]);
}

/** Seconds without a touch before the photo frame takes over */
const IDLE_AFTER = 120;

/** Switch the frame between the dashboard, slideshow and sleep screen on inactivity and sleep hours. */
function useIdle(phone: boolean) {
  useEffect(() => {
    if (phone) {
      if (ui.get().mode !== 'day') setMode('day');
      return;
    }
    resetIdle();
    document.addEventListener('pointerdown', resetIdle, true);
    const t = setInterval(() => {
      const s = ui.get();
      const sec = idleTick();
      const sleepy = isSleepTime(clockNow());
      // A locked mode (Leo, pet sitter) stays up when left alone, except that the frame still sleeps at
      // night (and wakes back into it)
      const locked = lock.get() !== null;
      // Cooking (the Kitchen screen, or a recipe open from anywhere) keeps the dashboard up, so the
      // recipe is still there when someone looks back at it
      const cooking = s.view === 'kitchen' || !!s.sheet?.stayAwake;
      if (s.mode === 'ambient' && sleepy) return setMode('sleep');
      if (s.mode === 'sleep' && !sleepy) return setMode(locked ? 'day' : 'ambient');
      if (s.mode === 'day' && sec >= IDLE_AFTER) {
        if (cooking) return;
        if (locked) {
          if (sleepy) setMode('sleep');
          return;
        }
        closeSheet();
        setMode(sleepy ? 'sleep' : 'ambient');
      }
    }, 1000);
    return () => {
      clearInterval(t);
      document.removeEventListener('pointerdown', resetIdle, true);
    };
  }, [phone]);

  // The kiosk dims the backlight while the sleep screen is up
  const sleeping = useUI((s) => s.mode === 'sleep');
  useEffect(() => setBacklight(sleeping ? 0 : -1), [sleeping]);
}
