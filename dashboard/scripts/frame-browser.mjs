// The browser `npm run frame` and `npm run frame:shot` pose as the frame with: Chrome for Testing at the
// frame's WebView version, downloaded once into .frame-chrome/ (gitignored), and the kiosk's user agent.
// When the frame's WebView updates (adb shell dumpsys package com.google.android.webview | grep
// versionName), change VERSION and the Chrome/ part of UA together.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSION = '140.0.7339.207';
export const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '.frame-chrome');

/** The Apolosign kiosk's user agent. "; wv)" marks it as the kiosk (IS_KIOSK in src/app/device.ts). */
export const UA =
  'Mozilla/5.0 (Linux; Android 16; Apolosign Calendar Build/BP2A.250605.031.A3; wv) ' +
  `AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/${VERSION} Safari/537.36`;

function findBinary() {
  const base = join(DIR, 'chrome');
  const build = existsSync(base) && readdirSync(base).find((d) => d.endsWith('-' + VERSION));
  if (!build) return null;
  const app = ['Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'];
  const candidates = [
    join(base, build, 'chrome-mac-arm64', ...app),
    join(base, build, 'chrome-mac-x64', ...app),
    join(base, build, 'chrome-linux64', 'chrome'),
  ];
  return candidates.find(existsSync) ?? null;
}

/** The browser's executable, downloaded first if it isn't there yet */
export function frameBrowser() {
  const found = findBinary();
  if (found) return found;
  console.log(`Downloading Chrome for Testing ${VERSION} (once, about 150 MB) into .frame-chrome/`);
  execFileSync('npx', ['-y', '@puppeteer/browsers@2.10.10', 'install', 'chrome@' + VERSION, '--path', DIR], {
    stdio: 'inherit',
  });
  const bin = findBinary();
  if (!bin) throw new Error('Chrome for Testing was downloaded but not found in .frame-chrome/');
  return bin;
}
