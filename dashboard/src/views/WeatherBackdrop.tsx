// A quiet moving picture of the weather behind the weather sheet: rain (with lightning in a storm),
// snow, the sun's slow rays, twinkling stars on a clear night, drifting clouds or fog. Drawn on one
// canvas only while the sheet is open, and as a single still frame when the device asks for less motion.
import { useEffect, useRef } from 'react';
import type { WxCond } from '../data/types';

type Paint = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number, dt: number) => void;

export function WeatherBackdrop({ cond, className }: { cond: WxCond; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    return canvas ? run(canvas, cond) : undefined;
  }, [cond]);
  // No fallback content inside, so screen readers pass over it
  return <canvas ref={ref} className={className} />;
}

/** Start drawing; returns the stop function */
function run(canvas: HTMLCanvasElement, cond: WxCond): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dark = document.documentElement.dataset.theme === 'dark';
  const paint = SCENES[cond](dark);
  // Capped: a soft picture doesn't need sharp pixels, and fewer of them is less work every frame
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  let w = 0;
  let h = 0;
  const size = () => {
    const r = canvas.getBoundingClientRect();
    w = r.width;
    h = r.height;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (still) paint(ctx, w, h, 0, 0);
  };
  const ro = new ResizeObserver(size);
  ro.observe(canvas);
  size();
  if (still) return () => ro.disconnect();

  let raf = 0;
  let last = performance.now();
  let t = 0;
  const frame = (now: number) => {
    // A long gap (the tab was hidden) shouldn't make everything jump
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    ctx.clearRect(0, 0, w, h);
    paint(ctx, w, h, t, dt);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
  };
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Falling streaks, slanted a little; a storm adds more of them and lightning */
function rain(dark: boolean, storm: boolean): Paint {
  const color = dark ? 'rgba(175, 195, 225, .32)' : 'rgba(70, 95, 135, .26)';
  // Positions are fractions of the canvas, so a resize keeps them spread out
  const drops = Array.from({ length: storm ? 150 : 100 }, () => ({
    x: Math.random(),
    y: Math.random(),
    len: rnd(10, 22),
    speed: rnd(0.9, 1.4),
  }));
  let flash = 0;
  let nextFlash = rnd(2, 5);
  return (ctx, w, h, t, dt) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const d of drops) {
      d.y += d.speed * dt * (storm ? 1.25 : 1);
      d.x -= d.speed * dt * 0.18;
      if (d.y > 1.05) {
        d.y = -0.05;
        d.x = Math.random() * 1.2;
      }
      const x = d.x * w;
      const y = d.y * h;
      ctx.moveTo(x, y);
      ctx.lineTo(x + d.len * 0.18, y - d.len);
    }
    ctx.stroke();
    if (!storm) return;
    // Lightning: a quick double pulse every few seconds
    if (t > nextFlash) {
      flash = 1;
      nextFlash = t + rnd(4, 9);
    }
    if (flash > 0) {
      const a = flash * (flash > 0.6 ? 1 : 0.5);
      ctx.fillStyle = dark ? `rgba(220, 225, 255, ${a * 0.22})` : `rgba(255, 240, 190, ${a * 0.35})`;
      ctx.fillRect(0, 0, w, h);
      flash = Math.max(0, flash - dt * 2.6);
    }
  };
}

/** Flakes drifting down, swaying side to side */
function snow(dark: boolean): Paint {
  const color = dark ? 'rgba(255, 255, 255, .75)' : 'rgba(125, 145, 180, .55)';
  const flakes = Array.from({ length: 90 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: rnd(1.4, 3.6),
    speed: rnd(0.05, 0.12),
    sway: rnd(8, 22),
    phase: rnd(0, Math.PI * 2),
  }));
  return (ctx, w, h, t, dt) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const f of flakes) {
      f.y += f.speed * dt;
      if (f.y > 1.03) {
        f.y = -0.03;
        f.x = Math.random();
      }
      const x = f.x * w + Math.sin(t * 0.8 + f.phase) * f.sway;
      const y = f.y * h;
      ctx.moveTo(x + f.r, y);
      ctx.arc(x, y, f.r, 0, Math.PI * 2);
    }
    ctx.fill();
  };
}

/** A warm glow in the top corner with slow-turning rays */
function sun(dark: boolean, strength = 1): Paint {
  return (ctx, w, _h, t) => {
    const cx = w - 110;
    const cy = 70;
    const pulse = 1 + Math.sin(t * 0.6) * 0.04;
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 340 * pulse);
    glow.addColorStop(0, `rgba(255, 196, 92, ${(dark ? 0.26 : 0.4) * strength})`);
    glow.addColorStop(1, 'rgba(255, 196, 92, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, 460);
    // Rays: thin wedges fading out from the centre
    const rays = 12;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 0.04);
    const ray = ctx.createRadialGradient(0, 0, 40, 0, 0, 420);
    ray.addColorStop(0, `rgba(255, 205, 110, ${(dark ? 0.12 : 0.2) * strength})`);
    ray.addColorStop(1, 'rgba(255, 205, 110, 0)');
    ctx.fillStyle = ray;
    for (let i = 0; i < rays; i++) {
      ctx.rotate((Math.PI * 2) / rays);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(420, -22);
      ctx.lineTo(420, 22);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  };
}

/** A clear night: a cool glow and twinkling stars */
function night(dark: boolean): Paint {
  const stars = Array.from({ length: 70 }, () => ({
    x: Math.random(),
    y: Math.random() * 0.6,
    r: rnd(0.8, 1.9),
    speed: rnd(0.8, 2.2),
    phase: rnd(0, Math.PI * 2),
  }));
  const rgb = dark ? '235, 238, 255' : '95, 105, 150';
  return (ctx, w, h, t) => {
    const cx = w - 110;
    const glow = ctx.createRadialGradient(cx, 70, 0, cx, 70, 300);
    glow.addColorStop(0, dark ? 'rgba(170, 185, 255, .16)' : 'rgba(140, 160, 230, .2)');
    glow.addColorStop(1, 'rgba(170, 185, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, 400);
    for (const s of stars) {
      const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase));
      ctx.fillStyle = `rgba(${rgb}, ${a * (dark ? 1 : 0.7)})`;
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  };
}

/** Big soft clouds drifting sideways */
function clouds(dark: boolean, n: number): Paint {
  const rgb = dark ? '205, 212, 230' : '120, 135, 160';
  const alpha = dark ? 0.07 : 0.13;
  const blobs = Array.from({ length: n }, () => ({
    x: Math.random(),
    y: rnd(0.02, 0.45),
    r: rnd(120, 220),
    speed: rnd(0.006, 0.016),
  }));
  return (ctx, w, h, _t, dt) => {
    for (const b of blobs) {
      b.x += b.speed * dt;
      if (b.x > 1.25) b.x = -0.25;
      const x = b.x * w;
      const y = b.y * h;
      const g = ctx.createRadialGradient(x, y, 0, x, y, b.r);
      g.addColorStop(0, `rgba(${rgb}, ${alpha})`);
      g.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - b.r, y - b.r, b.r * 2, b.r * 2);
    }
  };
}

/** Wide bands of haze drifting slowly back and forth */
function fog(dark: boolean): Paint {
  const rgb = dark ? '200, 205, 215' : '140, 150, 165';
  const bands = Array.from({ length: 6 }, (_, i) => ({
    y: 0.06 + i * 0.12,
    phase: rnd(0, Math.PI * 2),
    speed: rnd(0.08, 0.16),
  }));
  return (ctx, w, h, t) => {
    for (const b of bands) {
      const x = Math.sin(t * b.speed + b.phase) * w * 0.15;
      const y = b.y * h;
      const g = ctx.createLinearGradient(0, y - 40, 0, y + 40);
      g.addColorStop(0, `rgba(${rgb}, 0)`);
      g.addColorStop(0.5, `rgba(${rgb}, ${dark ? 0.08 : 0.12})`);
      g.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - w * 0.2, y - 40, w * 1.4, 80);
    }
  };
}

/** Two pictures over each other (a partly cloudy day: the sun behind drifting clouds) */
const both =
  (a: Paint, b: Paint): Paint =>
  (...args) => {
    a(...args);
    b(...args);
  };

const SCENES: Record<WxCond, (dark: boolean) => Paint> = {
  sun: (d) => sun(d),
  moon: night,
  partly: (d) => both(sun(d, 0.6), clouds(d, 4)),
  cloud: (d) => clouds(d, 7),
  rain: (d) => rain(d, false),
  storm: (d) => rain(d, true),
  snow,
  fog,
};
