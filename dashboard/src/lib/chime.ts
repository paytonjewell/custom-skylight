// The timer chime: three soft beeps made in the browser (Web Audio), so there's no sound file to load.

let ctx: AudioContext | null = null;

/**
 * One audio context for the page, made on first use. Browsers start it suspended until the page has
 * been touched, so a touch resumes it (unlockAudio); the frame's kiosk allows sound without one.
 */
function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
  } catch {
    return null; // no sound available
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/** Make sound possible from the first touch on, so a timer that ends later can be heard */
export function unlockAudio(): void {
  document.addEventListener('pointerdown', () => audio(), { once: true, capture: true });
}

export function chime(): void {
  const a = audio();
  if (!a) return;
  for (const t of [0, 0.35, 0.7]) {
    const o = a.createOscillator();
    const g = a.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, a.currentTime + t);
    g.gain.exponentialRampToValueAtTime(0.3, a.currentTime + t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + t + 0.3);
    o.connect(g).connect(a.destination);
    o.start(a.currentTime + t);
    o.stop(a.currentTime + t + 0.32);
  }
}
