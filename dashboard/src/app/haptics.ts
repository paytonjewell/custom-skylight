// Haptic taps, as in iOS: a confirming tap when something is checked off, a light tick when a choice
// changes or a threshold is crossed (a full swipe arming, pull to refresh), a firm press when a row is
// picked up to drag. On the phone app they're Android's own haptic feedback (HapticsPlugin.java);
// the frame has no motor, so elsewhere only the pick-up keeps its old short vibration.
import { IS_APP } from './device';

export type HapticKind = 'tick' | 'confirm' | 'press';

interface HapticsPlugin {
  tap(o: { kind: HapticKind }): Promise<void>;
}
// Wrapped in an object: a Capacitor plugin answers to `then` too, so a promise can't resolve to it
let native: Promise<{ haptics: HapticsPlugin }> | null = null;

export function haptic(kind: HapticKind): void {
  if (!IS_APP) {
    if (kind === 'press') navigator.vibrate?.(12);
    return;
  }
  native ??= import('@capacitor/core').then(({ registerPlugin }) => ({
    haptics: registerPlugin<HapticsPlugin>('Haptics'),
  }));
  // An app from before haptics has no such plugin: nothing happens
  native.then(({ haptics }) => haptics.tap({ kind })).catch(() => {});
}
