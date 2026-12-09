import { defineConfig } from 'vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import babel from '@rolldown/plugin-babel';
import { cloudflare } from '@cloudflare/vite-plugin';

// The oldest browser the app runs in is the frame's WebView 140 (the phones and the Mac are newer),
// so JS and CSS are built for Chrome 140: modern syntax and CSS nesting ship as written.
// The Cloudflare plugin runs the Worker (worker/index.ts: PIN gate + photo API) in the dev server,
// with local D1 and R2 kept in .wrangler/state. `vite build` outputs the app and the Worker together.
const TARGET = 'chrome140';
const CSS_TARGETS = { chrome: 140 << 16 }; // Lightning CSS encodes versions as major << 16

// React Compiler memoizes components and hooks, so a store change only redraws what it affects. A
// component it can't compile still works, just unmemoized: those are listed in the dev server and build
// output so they can be fixed.
const compilerLogger = {
  logEvent(file: string | null, e: { kind: string; fnLoc?: { start: { line: number } } | null; detail?: unknown }) {
    if (e.kind !== 'CompileError' && e.kind !== 'PipelineError') return;
    const d = e.detail as { reason?: string; options?: { reason?: string } } | undefined;
    const where = `${file?.slice(file.indexOf('/src/') + 1)}:${e.fnLoc?.start.line ?? '?'}`;
    console.warn(`[react-compiler] skipped ${where}: ${d?.reason ?? d?.options?.reason ?? e.kind}`);
  },
};

export default defineConfig({
  plugins: [react(), babel({ presets: [reactCompilerPreset({ logger: compilerLogger })] }), cloudflare()],
  css: {
    transformer: 'lightningcss',
    lightningcss: {
      targets: CSS_TARGETS,
      // Class names in a module become File_class_hash, so they can't collide with anything else.
      // Grid area names (grid-template-areas / grid-area) stay as written. Keyframes are still scoped,
      // so each module defines the animations it uses.
      cssModules: { pattern: '[name]_[local]_[hash]', grid: false },
    },
  },
  build: {
    target: TARGET,
    cssTarget: TARGET,
    cssMinify: 'lightningcss',
  },
  server: { host: true },
});
