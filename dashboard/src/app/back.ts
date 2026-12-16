// Going back a step, for Android's back button and edge swipe in the phone app (MainActivity.java
// calls window.appBack, and leaves the app when it answers false). One step at a time: close the open
// sheet, else leave the screen within a screen that's showing (registered with useBackStep, and
// sliding back as its own Back button does), else return to Today. On Today there's nowhere to go.
import { useEffect, useEffectEvent } from 'react';
import { isLauncher } from './launcher';
import type { ViewName } from './screens';
import { closeSheet, go, ui } from './ui';

const steps: { view: ViewName; back: () => void }[] = [];

/** While `active`, Back on `view` runs `back` (the most recent one first) */
export function useBackStep(view: ViewName, active: boolean, back: () => void): void {
  const run = useEffectEvent(back);
  useEffect(() => {
    if (!active) return;
    const step = { view, back: () => run() };
    steps.push(step);
    return () => {
      const i = steps.indexOf(step);
      if (i >= 0) steps.splice(i, 1);
    };
  }, [view, active]);
}

function goBack(): boolean {
  const { sheet, view } = ui.get();
  if (sheet) {
    closeSheet();
    return true;
  }
  for (let i = steps.length - 1; i >= 0; i--) {
    if (steps[i].view !== view) continue;
    steps[i].back();
    return true;
  }
  // As the home screen, Tasks is where Back ends
  const start = isLauncher() ? 'tasks' : 'home';
  if (view !== start) {
    go(start);
    return true;
  }
  return false;
}

export function startBack(): void {
  (window as Window & { appBack?: () => boolean }).appBack = goBack;
}
