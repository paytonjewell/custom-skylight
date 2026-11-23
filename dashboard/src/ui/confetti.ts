// Confetti (canvas-confetti) for finishing someone's tasks for the day. Skipped when the device asks
// for reduced motion. Colours come from the person's palette slot in the active theme.
import confetti from 'canvas-confetti';
import { ui } from '../app/ui';

/** Read a CSS colour variable (e.g. "--t1") from the page, as the theme sets it */
const cssColor = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/**
 * Our own canvas, drawn on the main thread. canvas-confetti's default draws from a worker through an
 * OffscreenCanvas, and in the phone app's WebView that worker's frames could stall when the page did
 * heavy work (switching tabs), leaving the last frame frozen on screen. It's added for a burst and
 * removed once the burst is over (or cleared).
 */
let canvas: HTMLCanvasElement | null = null;
let fire: confetti.CreateTypes | null = null;
/** Bursts still falling: the canvas goes once they've all landed */
let falling = 0;

function cannon(): confetti.CreateTypes {
  if (fire && canvas?.isConnected) return fire;
  canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:100';
  document.body.appendChild(canvas);
  fire = confetti.create(canvas, { resize: true, useWorker: false, disableForReducedMotion: true });
  return fire;
}

/** Stop any confetti and take its canvas away */
function clear(): void {
  fire?.reset();
  canvas?.remove();
  canvas = fire = null;
  falling = 0;
}

function burst(opts: confetti.Options): void {
  const shot = cannon()(opts);
  // Reduced motion: nothing fired, so the canvas isn't needed
  if (!shot) {
    if (!falling) clear();
    return;
  }
  falling++;
  const mine = canvas;
  void shot.then(() => {
    if (canvas === mine && --falling <= 0) clear();
  });
}

// Confetti belongs to the screen it was thrown on: a tab change or the app going to the background
// clears it, so none is left hanging over the next screen
let view = ui.get().view;
ui.subscribe(() => {
  if (ui.get().view === view) return;
  view = ui.get().view;
  clear();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clear();
});

/**
 * A burst from `from` (e.g. the person's column heading), in their colour. `everyone` = the last
 * person just finished too: a bigger burst from both sides of the screen.
 */
export function celebrate({
  from,
  tone,
  everyone = false,
}: {
  from?: Element | null;
  tone: number;
  everyone?: boolean;
}): void {
  const colors = [
    cssColor(`--t${tone}`),
    cssColor('--t1'),
    cssColor('--t2'),
    cssColor('--t3'),
    cssColor('--t4'),
    '#ffffff',
  ].filter(Boolean);
  const base = { colors };
  const r = from?.getBoundingClientRect();
  const origin = r
    ? { x: (r.left + r.width / 2) / innerWidth, y: (r.top + r.height / 2) / innerHeight }
    : { x: 0.5, y: 0.4 };
  burst({ ...base, particleCount: 90, spread: 75, startVelocity: 38, origin });
  if (!everyone) return;
  const at = canvas;
  setTimeout(() => {
    if (canvas !== at) return; // cleared in the meantime (a tab change)
    burst({ ...base, particleCount: 120, angle: 60, spread: 70, origin: { x: 0, y: 0.75 } });
    burst({ ...base, particleCount: 120, angle: 120, spread: 70, origin: { x: 1, y: 0.75 } });
  }, 250);
}
