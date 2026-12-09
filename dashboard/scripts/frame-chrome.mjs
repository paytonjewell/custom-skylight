#!/usr/bin/env node
// npm run frame: opens the local dashboard (npm run dev, http://localhost:5173) in the same browser
// engine as the frame, so frame-only layout bugs show up on this computer too.
//
// It uses Chrome at the frame's WebView version (./frame-browser.mjs), with:
// - the frame's user agent, so the app takes its kiosk paths (IS_KIOSK in src/app/device.ts)
// - the 1280×720 frame preview box (FRAME_PREVIEW), which dev mode always shows
// - its own profile in .frame-chrome/profile, apart from your normal Chrome
// Paint speed and touch quirks still only show on the real frame.
//
//   npm run frame                 open the dashboard
//   npm run frame -- --devtools   also open DevTools
//   npm run frame -- '#calendar'  open a screen
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { DIR, UA, VERSION, frameBrowser } from './frame-browser.mjs';

const URL = process.env.FRAME_URL ?? 'http://localhost:5173/';
const bin = frameBrowser();

const args = process.argv.slice(2);
const hash = args.find((a) => a.startsWith('#')) ?? '';
const flags = [
  '--user-data-dir=' + join(DIR, 'profile'),
  '--user-agent=' + UA,
  '--window-size=1340,840',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-component-update',
  '--disable-features=Translate',
  ...(args.includes('--devtools') ? ['--auto-open-devtools-for-tabs'] : []),
  URL + hash,
];

spawn(bin, flags, { detached: true, stdio: 'ignore' }).unref();
console.log(`Opened ${URL + hash} in Chrome ${VERSION} as the frame. Is npm run dev running?`);
