#!/usr/bin/env node
// npm run check:css: keeps the CSS on the design system's scales (css/tokens.css).
// - Spacing (gap, padding, margin): px values up to 40px come from the scale below. Bigger values are
//   sizes (room for a button, an indent under an icon), and calc() is for values worked out from other
//   sizes (e.g. calc(26px + 12px): a tick box and its gap), so neither is checked.
// - Corners: border-radius is a --r-* token, 999px for a pill, 50% for a circle, or 0.
// - Stacking: a z-index above 10 is one of the --z-* layers, so the app's layers stay in one list.
// - Type: a font-size is a token (--fs-* for text, --emoji-* for emoji in a tile, --num-* for the clocks
//   and temperatures), never a px or rem value.
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const SPACING = [0, 1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40];
const files = execSync("git ls-files 'css/*.css' 'src/*.css' 'src/**/*.css'", { encoding: 'utf8' }).trim().split('\n');
const spacing = /(?:^|[\s;{])((?:row-|column-)?gap|padding(?:-[a-z-]+)?|margin(?:-[a-z-]+)?)\s*:\s*([^;}]+)/g;
const zIndex = /(?:^|[\s;{])z-index\s*:\s*(-?\d+)/g;
const fontSize = /(?:^|[\s;{])font-size\s*:\s*([^;}]+)/g;
const radius = /(?:^|[\s;{])(border(?:-[a-z]+)*-radius)\s*:\s*([^;}]+)/g;

const problems = [];
for (const file of files) {
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      for (const [, prop, value] of line.matchAll(spacing)) {
        if (value.includes('calc(')) continue;
        const off = [...value.matchAll(/(\d+(?:\.\d+)?)px/g)]
          .map((m) => +m[1])
          .filter((v) => v <= 40 && !SPACING.includes(v));
        if (off.length)
          problems.push(`${file}:${i + 1}  ${prop}: ${off.map((v) => v + 'px').join(', ')} isn't on the spacing scale`);
      }
      for (const [, prop, value] of line.matchAll(radius)) {
        if (value.includes('calc(')) continue;
        const raw = [...value.matchAll(/(\d+(?:\.\d+)?)px/g)].map((m) => +m[1]).filter((v) => v !== 0 && v !== 999);
        if (raw.length)
          problems.push(`${file}:${i + 1}  ${prop}: ${raw.map((v) => v + 'px').join(', ')}: use a --r-* radius`);
      }
      for (const [, value] of line.matchAll(fontSize))
        if (/\d(?:px|rem)\b/.test(value) && !value.includes('calc('))
          problems.push(`${file}:${i + 1}  font-size: ${value.trim()}: use a --fs-*, --emoji-* or --num-* token`);
      for (const [, z] of line.matchAll(zIndex))
        if (+z > 10) problems.push(`${file}:${i + 1}  z-index: ${z}: use a --z-* layer from css/tokens.css`);
    });
}

if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\nSpacing scale: ${SPACING.join(', ')} (px). Use calc() for a value worked out from other sizes.`);
  process.exit(1);
}
