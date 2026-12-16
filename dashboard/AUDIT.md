# White Lotus HQ audit (December 2026)

This audit covers `dashboard/` (the app, the Worker, CSS, tests and tooling) and the repository around it. Nothing was changed; every figure below was measured on `main` at `436c8d7`. Links are relative to this file.

## Summary

The codebase is in good shape. `npm run check` passes in about 6 seconds (typecheck, Biome on 300 files, 220 tests in 38 files, and knip with nothing unused). There are 18 lint suppressions, no TypeScript suppressions and 3 `any`s. The conventions in CLAUDE.md are followed closely, and most comments explain _why_. So most of this report is about removing things rather than fixing them.

Three changes would do the most good:

1. **Drop the old frames' limits.** Both older frames are retired: the Pastigio ran WebView 106 and the Skylight 124. The lowest browser you now support is the Apolosign's WebView 140, which updates through the Play Store, and your phones run current Chrome. Yet the build still targets Chrome 106 for JS and Chrome 61 for CSS, and code, comments and tooling still work around those devices.
2. **Finish the design system.** Font sizes are well tokenised: 413 uses of the `--fs-*` scale, and 38 of the 40 raw sizes are display numbers and emoji, which CLAUDE.md allows. Nothing else is:
   - **Spacing:** 1,024 gap/padding/margin declarations use 39 distinct px values. Only 35 of them use a variable.
   - **Radii and shadows:** about 20 raw radius values and 98 raw shadows.
   - **Layers and motion:** 20 different z-index values and 20 different durations.
   - **Duplicated components:** there are five check-box designs, two toggle-row designs and one switch.
3. **Prune the repository.** 375 of the 836 tracked files (45%) are the upstream project's frame-rooting guides and scripts, which no current device needs. **Done on 2026-12-09** (§1).

| Area                         | Size                                                                 |
| ---------------------------- | -------------------------------------------------------------------- |
| App TS/TSX (`src/`)          | 23.6k lines                                                          |
| CSS (`css/`, `*.module.css`) | 4.55k lines, 229 KB of source                                        |
| Worker                       | 5.6k lines (plus a 16.3k-line generated `worker-configuration.d.ts`) |
| Tests                        | 4.8k lines, 220 tests                                                |
| Main JS bundle               | 610 KB minified, 201 KB gzipped                                      |
| Main CSS bundle              | 162 KB minified, 27 KB gzipped                                       |

## Top recommendations, ranked by value for effort

Effort: **S** = under an hour, **M** = a few hours, **L** = a day or more.

| #   | Change                                                                                                                   | Why                                                                                                       | Effort              |
| --- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | ------------------- |
| 1   | **Done:** [raise the browser floor to Chrome 140](#21-build-targets)                                                     | Removes workarounds and unlocks native CSS features                                                       | Done                |
| 2   | **Done:** [set `color-scheme` for each theme](#23-platform-features-that-replace-js-or-hacks)                            | **Likely bug:** native controls use light colours inside Dark                                             | S                   |
| 3   | **Done:** [share the Tasks logic between the screen and the widget](#52-worker)                                          | There are 3 copies of `doneLast`, and the widget rebuilds each row's subtitle itself                      | S                   |
| 4   | **Done:** [prune the upstream material](#1-repository-size-and-layout)                                                   | 375 fewer tracked files, 8.8 MB less in the working tree                                                  | Done                |
| 5   | **Done:** [one check box, one toggle row, shared delete and error styles](#42-components-that-exist-in-several-versions) | 5 check-box designs; a hard-coded `#bdbdbd` ignores Dark                                                  | M                   |
| 6   | **Done:** [token scales for space, radius, elevation, z-index and motion](#41-token-coverage)                            | Over 1,000 raw values                                                                                     | M, then gradual     |
| 7   | **Done (zoom):** [stop scaling the frame's stage](#3-the-frames-scaled-stage) (try `zoom` first)                         | Crisper hairlines; 6 gesture files stop correcting for the scale; `<dialog>` and popovers become possible | S to try, L in full |
| 8   | **Done (inert, not top layer):** [sheets on `<dialog>`](#51-app)                                                         | The screen behind a sheet becomes unreachable; focus, Escape and outside-tap closing come built in        | M, after #7         |
| 9   | **Done:** [one gesture helper](#51-app)                                                                                  | 6 separate drag state machines                                                                            | M                   |
| 10  | [Hono and Valibot in the Worker](#52-worker)                                                                             | 91 client methods restate 74 hand-matched routes; request bodies are validated by hand                    | L                   |

---

## 1. Repository size and layout

**Done on 2026-12-09.** Removed:

- the upstream frame-hacking material: `docs/` (232 files, 7.8 MB) and `scripts/` (143 files, 1 MB), rooting guides and tools for the BIUFRAME, PF1007L, Skylight and Pastigio frames;
- the community process: the issue and pull-request templates, `SECURITY.md` and `.agents/skills/triage-contributions/`;
- the kiosk's Windows build, `kiosk/build.ps1`.

Also replaced the root [README](../README.md) with a short one, cut the root `.gitignore` and `.gitattributes` down to what the dashboard uses, and trimmed [the kiosk README](kiosk/README.md) from 369 lines of notes on other frames to the controls, options and behaviour of the kiosk you run. Everything removed is still in git history; the last commit before the removal is `436c8d7`.

Kept on purpose:

- [`../LICENSE`](../LICENSE). The dashboard and kiosk started as Wes Bos's MIT-licensed code, and the licence asks that his notice stays with copies.
- The Capacitor template tests (`android/app/src/test/…ExampleUnitTest.java`, `androidTest/…ExampleInstrumentedTest.java`). Any change under `android/` makes CI build and publish a new phone-app version, so remove them together with the next real phone-app change.
- [`src/app/Diag.tsx`](src/app/Diag.tsx), the `?diag` overlay from the prototype, because it's app code. Its experiment switches were for ruling out slow rendering on the old frames, and DevTools over CDP now shows more, so it can go whenever you like.
- `../backups/` (920 MB of eMMC images of the retired frames), `../diagnostics/` (28 MB) and `../frames/`. They are local and git-ignored, so not part of the repo; they're worth moving to cold storage.
- The kiosk's `com.wesbos.homehq` package name. Changing an application id means reinstalling the kiosk, which is the frame's Home app.

Deleting files shrinks the working tree and searches, but not a fresh clone, because history keeps them. You could still make `dashboard/` the repository root, which would remove the `root: dashboard/` indirection from lefthook and both CI workflows.

---

## 2. Drop the old frames' limits

**§2.1 and §2.2 done on 2026-12-09.** The build targets Chrome 140 and TypeScript ES2024. The redundant `-webkit-` prefixes are gone (23), as is the button `align-items` fix (checked on the frame: WebView 140 already defaults to `normal`). The stale device comments are fixed, and `npm run frame` / `frame:shot` use Chrome for Testing 140.0.7339.207 with the Apolosign's user agent (`scripts/frame-browser.mjs`). From §2.3, `inset: 0` (27) and `Map.groupBy` (5) are done too. Still open from §2.3: `color-scheme`, `light-dark()`, relative colours, `<dialog>` and popovers, `field-sizing`, `text-box`, `text-wrap` and `toBase64`. The 81 flat phone rules are valid as they are, so nest them only when you're in those files anyway. Result: main CSS 161.6 KB → 153.1 KB (26.5 KB gzipped), nesting kept natively, JS unchanged.

### 2.1 Build targets

[`vite.config.ts:47-48`](vite.config.ts#L47-L48) builds JS for Chrome 106 and CSS for Chrome 61, and Lightning CSS uses the same Chrome 61 target ([line 20](vite.config.ts#L20)). The comment at [lines 6-19](vite.config.ts#L6-L19) explains rules that exist only for WebView 106. One of them is "put `.phone &` only inside a single-class parent, or write a flat rule after it". That rule is why about 80 phone overrides are flat rules (70 in modules, 11 in `css/`), while the other 229 are nested.

**What to do (S):** make one constant, `chrome140`, and use it for `build.target`, `cssTarget` and Lightning CSS (`{ chrome: 140 << 16 }`). That gives you:

- **Native nesting.** Lightning CSS keeps nesting as written, so the "flat rule after the parent" rule and its comment go away, and the 81 flat phone rules can nest like the rest.
- **Modern colour syntax in source:** 8-digit hex, `color-mix()`, `oklch()` and relative colours (see §2.3).
- **Fewer hand-written prefixes.** You can delete `-webkit-backdrop-filter` (13 uses), `-webkit-mask` and `-webkit-mask-image` (5), `-webkit-appearance`, `-webkit-user-select` (4) and `-webkit-font-smoothing` (which does nothing on Android). Keep `-webkit-line-clamp` and `-webkit-box`, which Chrome still needs.
- **Newer JS built-ins.** In both tsconfigs, raise `lib` from `ES2022` to `ES2024` or `ESNext`. That brings `Map.groupBy`, `Object.groupBy`, `toSorted`, `toReversed`, `Promise.withResolvers` and the Set methods (§2.3).

To be clear about the size: I compiled all 53 CSS files at both targets. The output shrinks only about 5% (194.6 KB to 185.3 KB raw, 31.7 KB to 31.1 KB gzipped). The payoff is simpler source and access to newer features, not bytes.

### 2.2 Workarounds and comments for devices you no longer have

| Where                                                                                                                         | What it says                                                                   | What to do                                                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`css/tokens.css:1`](css/tokens.css#L1)                                                                                       | "Target: Android WebView 106: no nesting, no color-mix(), no oklch(), no dvh." | Rewrite the header                                                                                                                                                |
| [`css/base.css:35-40`](css/base.css#L35-L40)                                                                                  | `align-items: normal` on buttons for Chrome 124                                | Test on WebView 140; probably delete                                                                                                                              |
| [`css/components.css:365`](css/components.css#L365), [`Tasks.module.css:202-203`](src/views/tasks/Tasks.module.css#L202-L203) | Dragged copies aren't scaled because the frame's GPU left black specks         | That GPU was the Skylight's MT8786. Re-test on the RK3576: an iOS-style lift (scale up on pick-up) may now be fine                                                |
| [`vite.config.ts:6-19, 23`](vite.config.ts#L6-L23)                                                                            | The WebView 106 rules, and "the frame's MT8786 is slow" (the Skylight's chip)  | Delete along with the target change                                                                                                                               |
| [`WeatherBackdrop.tsx:26`](src/views/WeatherBackdrop.tsx#L26)                                                                 | The device-pixel cap exists because "the frame's GPU is slow"                  | Re-measure on the Apolosign, then keep it or reword it                                                                                                            |
| [`ui/touchGuard.ts:1`](src/ui/touchGuard.ts#L1)                                                                               | "106 on the Pastigio frame, 140 on the Apolosign"                              | Keep the guard, which WebView 140 still needs; mention only the Apolosign                                                                                         |
| [`app/useFrameStage.ts:31-33`](src/app/useFrameStage.ts#L31-L33)                                                              | What the Skylight reported (1315×740)                                          | Reword                                                                                                                                                            |
| [`app/layout.ts:2`](src/app/layout.ts#L2), [`:23`](src/app/layout.ts#L23)                                                     | "A fixed 1280×800 stage" and "Chrome 124"                                      | Reword                                                                                                                                                            |
| [`app/App.module.css:37-38`](src/app/App.module.css#L37-L38)                                                                  | "-webkit- prefix for older Android WebViews"                                   | Delete the prefix and the comment                                                                                                                                 |
| [`SearchSheet.tsx:65-67`](src/views/search/SearchSheet.tsx#L65-L67)                                                           | "height: auto can't be animated on older WebViews"                             | Keep the JS, but fix the reason. Even with `interpolate-size`, a height that changes because the content changed doesn't transition, so measuring is still needed |
| [`scripts/frame-chrome.mjs:20`](scripts/frame-chrome.mjs#L20), [`frame-shot.mjs`](scripts/frame-shot.mjs)                     | Pinned to Chrome for Testing 124 with the Skylight's user agent                | Pin to the frame's current WebView version, and update the "The frame" section of CLAUDE.md to match                                                              |
| [`css/tokens.css:150`](css/tokens.css#L150)                                                                                   | `--alert: … /* now-line, overdue */`                                           | Overdue items no longer use it (no guilt colours); fix the comment                                                                                                |

### 2.3 Platform features that replace JS or hacks

The Chrome column is the version that shipped each feature. Everything below is available at the WebView 140 floor, except the last row.

| Feature                                                                           | Chrome                       | What it replaces here                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `color-scheme: light` / `dark` on each theme block                                | all                          | **Nothing sets it today.** So in Dark, the browser still draws native controls in the light scheme. That covers the time fields in [TaskSheet](src/views/tasks/TaskSheet.tsx#L370) and [AddEventSheet](src/views/calendar/AddEventSheet.tsx#L491) (their built-in icon and default colours), and the date picker behind [`DateChip`](src/ui/Chip.tsx#L40) where Chrome draws it. Android's own picker dialogs may follow the system theme instead, so check on the phone and the frame. Setting it also makes `light-dark()` (next row) work |
| `light-dark()`                                                                    | 123                          | Write a colour's light and dark values in one place instead of two theme blocks. It also replaces the `[data-theme="dark"] [style*="--c-dim-rgb"] { … !important }` hack ([tokens.css:223-228](css/tokens.css#L223-L228)): set `--c: light-dark(colour, dimmed colour)` inline instead                                                                                                                                                                                                                                                       |
| Relative colours: `rgb(from var(--t1) r g b / .3)`                                | 119 (131 for `currentcolor`) | Every `-rgb` twin token (`--t0-rgb` … `--t4-rgb`, `--ink-rgb`, `--accent-rgb`, `--action-rgb`, `--c-rgb`, `--c-dim-rgb`). Also the `--label-2…4` values that copy the ink's RGB by hand ([tokens.css:112-114](css/tokens.css#L112-L114), [188-190](css/tokens.css#L188-L190))                                                                                                                                                                                                                                                                |
| `<dialog closedby="any">` opened with `showModal()`                               | 134                          | The sheets' Escape listener, scrim and click-outside handling. It also adds what sheets lack: keeping focus inside and making the page behind unreachable. Blocked on the frame until §3 is done                                                                                                                                                                                                                                                                                                                                             |
| `@starting-style` and `transition-behavior: allow-discrete`                       | 117                          | Entry and exit animations for dialogs and popovers in CSS. That retires the sheet and menu uses of `useLeaving`, which re-inserts removed DOM nodes through a MutationObserver                                                                                                                                                                                                                                                                                                                                                               |
| Popover API and anchor positioning                                                | 114 / 125                    | The phone's More menu, the HomeCalendar menu (a scrim plus z-index 20/21) and the `useThumb` highlight. These were already recommended in your 2026-12-08 native-HTML audit; they need §3 first                                                                                                                                                                                                                                                                                                                                              |
| `field-sizing: content`                                                           | 123                          | Fixed `rows={2}` on the notes textareas                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `text-box: trim-both cap alphabetic`                                              | 133                          | Uneven space above and below labels in pills, chips, buttons and badges. Trimmed to Inter's cap height, equal padding looks equal                                                                                                                                                                                                                                                                                                                                                                                                            |
| `text-wrap: balance` and `pretty`                                                 | 114 / 117                    | Orphans in sheet titles, empty-state lines and hints. Used once today                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `inset: 0`                                                                        | 87                           | 22 copies of `top: 0; right: 0; bottom: 0; left: 0` (3 places already use `inset`)                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `Map.groupBy`                                                                     | 117                          | Five `map.set(k, [...(map.get(k) ?? []), x])` loops, which copy the array on every row: [lists.ts:29](worker/lists.ts#L29), [chores.ts:133](src/data/chores.ts#L133), [tasks.ts:44](src/data/tasks.ts#L44), [:51](src/data/tasks.ts#L51), [Recipes.tsx:111](src/views/recipes/Recipes.tsx#L111)                                                                                                                                                                                                                                              |
| `Uint8Array.prototype.toBase64` and `fromBase64` with `{ alphabet: 'base64url' }` | 140                          | Four hand-written base64url conversions in the Worker: [auth.ts:114](worker/auth.ts#L114), [webpush.ts:6-11](worker/webpush.ts#L6-L11), [google.ts:158](worker/google.ts#L158), [fcm.ts:43](worker/fcm.ts#L43). Check that the Workers runtime and the TS `lib` have them first                                                                                                                                                                                                                                                              |
| Temporal (`PlainDate`, `PlainTime`)                                               | 144                          | **Later.** These map one-to-one onto your `'YYYY-MM-DD'` and `'HH:MM'` strings. The frame's last recorded version was 140, and I couldn't confirm that Workers support Temporal. Revisit once the frame reports 144 or newer                                                                                                                                                                                                                                                                                                                 |

**Keep as JS.** I agree with the 2026-12-08 audit on these: Pager, Slideshow, SwipeRow, drag and reorder, drag-to-close, pull-to-refresh, `useListMotion`, MonthGrid's lane fit and SearchSheet's `useGrowToFit`. The phone's page bar (an IntersectionObserver in [`headers.tsx:132`](src/ui/headers.tsx#L132)) is also fine as it is.

---

## 3. The frame's scaled stage

[`useStageFit`](src/app/useFrameStage.ts#L17-L44) lays the frame out 800 px tall and 1422 px wide (the 16:9 width at that height), then shrinks it with `transform: scale(0.9)` to fit the screen's 1280×720. That costs three things:

1. **Edges aren't pixel-sharp.** Each CSS pixel becomes 0.9 px, which at the frame's pixel ratio of 1.5 is 1.35 device pixels. So 1 px hairlines, borders and box edges fall between device pixels and get smoothed. The Pager already switches `will-change` on and off just to keep its text crisp ([Pager.tsx:59-62](src/ui/Pager.tsx#L59-L62)).
2. **Every gesture has to undo the scale.** Each of these divides by `getBoundingClientRect().width / offsetWidth`:
   - [useSwipeAway.ts:67](src/ui/useSwipeAway.ts#L67) and [useSwipeReveal.ts:105](src/ui/useSwipeReveal.ts#L105)
   - [useHoldReorder.ts:105](src/ui/useHoldReorder.ts#L105) and [useReveal.ts:22](src/ui/useReveal.ts#L22)
   - [Slideshow.tsx:74-77](src/views/Slideshow.tsx#L74-L77) and [eventDrag.tsx:51](src/views/calendar/eventDrag.tsx#L51)
3. **It blocks native pop-ups.** `<dialog>`, popovers and anchor positioning render in the browser's top layer, which ignores ancestor transforms. That is what your native-HTML audit ran into.

There are two ways out:

- **A. A quick experiment (S).** Swap `transform: scale(s)` for `zoom: s`, which Chrome standardised in version 128. Layout then happens at the final size, so edges line up with device pixels. Check three things on the real frame:
  - whether hairlines and text look sharper;
  - whether a `<dialog>` opened inside the stage is zoomed too (it should be, since zoom is inherited through the DOM, but test it);
  - how each of the 6 gesture corrections behaves, because the ratio they read may change.
- **B. The full fix (L).** Lay the frame out natively at 1280×720, at scale 1. In code this is small: `STAGE_H = 720` and the stage's height in [App.module.css:8-9](src/app/App.module.css#L8-L9). The real work is a design pass to fit everything into 10% less room. Do it together with the spacing scale (§4.1), multiplying the frame's tokens by 0.9 and rounding (for example `--fs-md` 17 → 15 px, `--tap` 60 → 54 px, `--pad` 28 → 24 px), so you only re-check every screen once.
  - Removes the stage's transform, all 6 gesture corrections and the top-layer problem.
  - Makes the 1280×720 dev preview exactly what the frame shows.

---

## 4. Design system

### 4.1 Token coverage

Measured across all 53 CSS files:

| Property                             | Uses a token | Raw values                                                                         | Distinct raw values |
| ------------------------------------ | ------------ | ---------------------------------------------------------------------------------- | ------------------- |
| `font-size`                          | 413          | 40 (38 are display numbers and emoji, which are allowed; see §4.3 for the other 2) | 20                  |
| Spacing (`gap`, `padding`, `margin`) | 35           | about 990                                                                          | 39 px values        |
| `border-radius`                      | 111          | about 95 (not counting `50%` and `999px`)                                          | 20                  |
| `box-shadow`                         | 23           | 98                                                                                 | about 40            |
| `z-index`                            | 0            | 52                                                                                 | 20 (−1 up to 100)   |
| Durations                            | 0            | about 60                                                                           | 20                  |
| Easing                               | 23           | 1 (the menu's spring)                                                              | n/a                 |

Suggested tokens:

- **Spacing.** Base it on 4 px, with 2 px half-steps: 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48.
  - Most of today's values are already close: 4, 6, 8, 10, 12, 14, 16 and 18 make up about 80% of declarations.
  - The rest look like drift: 3, 5, 7, 9, 11, 17, 22, 26, 30, 34 and 38 px.
  - 10, 14 and 18 are used a lot (138, 117 and 55 times). Whether they snap to 8/12, 12/16 and 16/20 is a design call, so decide it during the frame pass in §3.B.
  - Adopt the scale gradually: new code uses tokens, and older files move over when touched.
- **Radius.** Keep `--r` and `--r-sm`, and add:
  - `--r-lg` for sheets (now a raw 28 px, and 22 px on phones);
  - `--r-md` for the raw 16 px (17 uses) and 18 px (12 uses);
  - `--r-xs` for the raw 10 px (13 uses);
  - `--r-2xs` for 6 to 8 px.

  Where something sits close inside a rounded parent (a highlight inside a track, a picture in a tile, swipe actions in a row), use concentric radii: the inner radius is the outer radius minus the gap.
- **Elevation and rings.** Keep `--raise` and `--raise-sm`, and add:
  - `--shadow-float` for menus and popovers (now 5 slightly different `0 12px 36px` shadows);
  - `--shadow-drag` for dragged copies (`0 16-18px 40px` at .25 to .35);
  - `--shadow-fab` for the + button.

  Outline rings drawn as `inset 0 0 0 Npx` appear more than 60 times. Make them tokens:
  - `--ring`: 1 px in `--separator-opaque` (18 uses);
  - `--ring-2`: 2 px (11 uses);
  - `--ring-on`: 2 px in ink, for something chosen (11 uses);
  - `--ring-error`: 2 px in the alert colour (3 uses).
- **Z-index.** Write the stacking order down as tokens: sticky 6, FAB 20, floating 30, menu 40, sheet 50, banner 61, ambient 65, lock 66, sleep 67, alarm 70, drag 100. Moving sheets and menus to the top layer later makes most of these unnecessary.
- **Motion.**
  - `--dur-1: .12s` for presses;
  - `--dur-2: .2s` for fades and colour changes (`.2s` and `.22s` together appear 24 times);
  - `--dur-3: .32s` for glides (`.3s`, `.32s` and `.34s` together appear 11 times);
  - `--dur-sheet: .5s`;
  - name the menu's spring `--ease-pop`, now inline at [components.css:329](css/components.css#L329).
- **Colour.**
  - `--alert-ink` for the 4 `#fff`s on alert backgrounds;
  - `--scrim` for `rgba(0,0,0,.5)`;
  - `--handle` for `rgba(128,128,128,.45)`;
  - `--photo-bg` for the `#000` and `#111` behind photos.
  - Replace the two `#bdbdbd`s with `--separator-opaque` (see §4.2).
- **Duplicated theme code.**
  - The `--backdrop` gradient is written twice ([tokens.css:77-83](css/tokens.css#L77-L83), [159-165](css/tokens.css#L159-L165)). Declare it once on `:root, [data-theme]` and let each theme change only `--mesh` and the two base colours. It has to be declared on `[data-theme]` too so the theme previews still work.
  - The `-rgb` twins go away with relative colours (§2.3).
- **Name colours by role.** `--alert` is used for delete buttons and errors, the calendar's now-line, and the favourite heart. Give destructive actions their own `--destructive`, and point `--now-line` and `--favorite` at the same value, so adjusting one doesn't move the others.
- **Stop regressions.** Add a small check to `npm run check` that fails on new raw colours, z-indexes or durations outside `tokens.css`. A 20-line script does this; Stylelint with `stylelint-declaration-strict-value` is the package route.

### 4.2 Components that exist in several versions

**Check boxes: five designs.**

- [base.css:48](css/base.css#L48): a 24 px square filled with `--action`, used on settings screens.
- [ChecklistView.module.css:90](src/views/lists/ChecklistView.module.css#L90) and [GroceryList.module.css:74](src/views/lists/GroceryList.module.css#L74): the same 34 px circle defined twice. Its ring is a hard-coded `#bdbdbd`, so it doesn't change in Dark, and it fills with `--accent`.
- [RecipeSheet.module.css:56](src/views/recipes/RecipeSheet.module.css#L56): a 24 px square filled with ink.
- [Tasks.module.css:88](src/views/tasks/Tasks.module.css#L88): filled with the person's colour, with a tick that draws itself.
- [House.module.css:72](src/views/tasks/House.module.css#L72): a 34 px circle in `--clean`.

Make one `Check` component (circle or square, plus a colour) and give everyone the drawn tick from Tasks.

**On/off settings: four implementations.**

- [TaskSheet.module.css:8](src/views/tasks/TaskSheet.module.css#L8) uses a 28 px box with md and sm text.
- [CalendarSettings.module.css:24](src/views/calendar/CalendarSettings.module.css#L24) uses a 24 px box with md and xs text.
- [ThemeSheet.module.css:43](src/app/ThemeSheet.module.css#L43) has a 56×32 switch.
- Admin uses plain check boxes.

Your design notes already list iOS-style switches as next. Build one `ToggleRow` (title, hint, checked, onChange) on `<input type="checkbox" role="switch">` and use it in all four places.

**Smaller repeats:**

- The red text button `.delete { margin-right: auto; color: var(--alert); }` is written in 6 modules: AddEventSheet, EventSheet, ChristmasSheets, RecipeSheet, House and TaskSheet. Move it to components.css as `.btn--destructive`.
- The error-text style is written 7 times (`.error`, `.err`, `.remindError`), and the invalid-field style 4 times (`.invalid`, `.isMissing`). Replace them with one `.field-error`, and style invalid fields with `[aria-invalid="true"]`, which also tells screen readers.
- **Form fields.** `<div className="label">` comes before a control 56 times, and each sheet's module sets its own margins. A `Field` component (label, optional hint, control) would make the spacing consistent and tie each label to its control properly.

**Confirming a repeating delete.** [`DeleteRepeating`](src/views/calendar/AddEventSheet.tsx#L101-L136) rebuilds [`openScopeChoice`](src/views/tasks/ScopeChoice.tsx). Also, ScopeChoice, RepeatPicker, RepeatEnds, repeatControls and repeatRules all live in `views/tasks/` but are imported by the calendar. Move them to `src/ui/` or a shared `views/repeat/` folder.

### 4.3 Type and polish

- **Text trimming.** Use `text-box: trim-both cap alphabetic` on `.btn`, `.chip`, `.seg button`, badges and pill counts. This is the cheapest way to make labels sit exactly in the middle of their pills.
- **Text wrapping.** Use `text-wrap: balance` on `.sheet-h`, `.page-head h1` and `EmptyNote`, and `text-wrap: pretty` on `.sheet-p` and hints.
- **Text that's too small.** The phone month grid's event labels are 9 px ([MonthGrid.module.css:47](src/views/calendar/MonthGrid.module.css#L47), [:60](src/views/calendar/MonthGrid.module.css#L60)). That's below the type scale's smallest size (11 px) and below the usual legibility minimum for phones. Use `--fs-2xs` and show fewer events per day instead.
- **Times are formatted two ways.**
  - 15 files use `fmt.time`, `fmt.hour` and `fmt.range`, which always write 12-hour English.
  - 2 files use [`fmtTime`](src/lib/days.ts#L9), which follows the device's settings.
  - On your phones they match, but a device set to 24-hour would show "16:00" on Tasks and "4:00 PM" on the Calendar.
  - Pick one. Cached `Intl.DateTimeFormat` objects in `fmt.ts` would do; keep your own "Sept" and "June" if you prefer them, since Intl would write "Sep" and "Jun".
- **Weights and line heights.**
  - Six font weights are in use (300 to 800); 700 and 800 appear 11 times between them. See whether 600 does the job, which would leave 400, 500 and 600 (plus the serif's weights).
  - There are 12 different line heights. Three or four tokens would cover them: 1, 1.15 to 1.2, and 1.4.
- **Fragile selectors.**
  - [`components.css:189`](css/components.css#L189), `.chip[style]`, styles _any_ chip with an inline style as a person's chip. Make that explicit with a class or a data attribute.
  - The press feedback ([components.css:20](css/components.css#L20)) and the view-transition naming ([:346](css/components.css#L346)) find the rail with `nav[aria-label="Sections"]`. Renaming the label would break both, so use a class or a data attribute.
- **Formatting.** [ChecklistView.module.css](src/views/lists/ChecklistView.module.css) is the only file with one declaration per line (90% of its lines); every other file uses the compact style. Reformat it to match.

---

## 5. Architecture

### 5.1 App

1. **Sheets** ([Overlays.tsx](src/app/Overlays.tsx#L12-L47)).
   - Today a sheet has no `role="dialog"`, `aria-modal` or `aria-labelledby`, focus can leave it, and the screen behind stays reachable by keyboard and TalkBack.
   - **Quick fix now (S):** add `role="dialog" aria-modal="true"` to `.sheet`, and set `inert` on `<main>` while a sheet is open.
   - **Proper fix after §3 (M):** use `<dialog closedby="any">` with `showModal()`, `::backdrop` in place of `.sheet-scrim`, and the CSS exit animation from §2.3. That removes the keydown listener, the scrim's click handler and the sheet half of `useLeaving`. Dragging down to close and the half-height detent stay as they are.
   - **Two small cleanups:**
     - `openSheet` records "compact" as a class name, and [App.tsx:64](src/app/App.tsx#L64) reads it back with `cls?.includes('sheet--compact')`. Store `compact` on `SheetSpec` instead.
     - [`fullHeight()`](src/app/Overlays.tsx#L89-L98) measures `--safe-top` by adding a hidden probe element. Read `getComputedStyle(el).top` instead, or register `--safe-top` with `@property` as a `<length>` so it reads back in px.
2. **Gestures.** Six drag state machines each write their own version of the same parts:
   - **Which ones:** `useSwipeAway`, `useSwipeReveal`, Pager, Slideshow's `useSwipeNav`, the sheets' drag-to-close and `usePullToRefresh`.
   - **How far a finger moves before it counts as a drag:** 6, 8, 8, 8, 10, and 10 or 12 px ([Overlays.tsx:117](src/app/Overlays.tsx#L117), [Pager.tsx:113](src/ui/Pager.tsx#L113), [usePullToRefresh.ts:61](src/app/usePullToRefresh.ts#L61), [useSwipeAway.ts:7](src/ui/useSwipeAway.ts#L7), [useSwipeReveal.ts:13](src/ui/useSwipeReveal.ts#L13), [Slideshow.tsx:201](src/views/Slideshow.tsx#L201)).
   - **The rest:** locking to one direction, pointer capture, flick speed (0.5 px/ms in two files, 0.4 and 0.5 in Overlays) and the stage-scale correction.

   A shared `ui/drag.ts` of about 80 lines, something like `trackDrag(el, { axis, slop, onMove, onEnd({ dx, dy, vx, vy }) })`, would make every gesture feel the same, which is the iOS consistency you're after. Each hook would then keep only what's unique to it. This was left open on 2026-12-01; `@use-gesture` stays rejected.
3. **Hidden screens.** Every screen you've visited stays mounted with `content-visibility: hidden`, and each one is passed `active` so it can pause its own work.
   - React 19.3's `<Activity mode="hidden">` does this natively. It keeps state and DOM, stops effects (timers, observers, animation loops) while hidden and restarts them on return, and renders hidden updates at low priority. Your installed React already exports it.
   - The `active` props in Calendar (scrolling to now), Home (the edge fade) and Photos (the preview) would become effects that run when the screen is shown again.
   - **Try it first (M).** Wrap each `<section>`, then confirm that scroll positions survive `display: none` on both layouts (Next.js's guide says they do), and update the view-transition selector `section:not([inert])`.
4. **Big form sheets.** These are the hardest files to read.
   - [TaskSheet.tsx](src/views/tasks/TaskSheet.tsx) holds 25 `useState`s, swaps between "just this one" and "every time" through aliases ([`W/setW`, `S/setS`, `R/setR`, `N/setN`, lines 110-117](src/views/tasks/TaskSheet.tsx#L110-L117)), and checks `!one &&` about ten times. Split it into `TaskForm` and `OccurrenceForm`, sharing `WhoField`, `SlotField` and `ReminderFields`.
   - TaskSheet and AddEventSheet (21 states) both keep `ends`, `count` and `until` as separate states and build the same `RepeatEnd` from them ([TaskSheet.tsx:139-140](src/views/tasks/TaskSheet.tsx#L139-L140), [AddEventSheet.tsx:303-304](src/views/calendar/AddEventSheet.tsx#L303-L304)). If `RepeatEnds` took `value: RepeatEnd` and `onChange`, its 6 props would become 2.
5. **Data actions.** There are about 60 pairs of an instant `set(…)` followed by a background `saveX(() => api.y())`. They're explicit and easy to follow, so I wouldn't abstract them. Two small moves:
   - The generic list helpers that [christmas.tsx](src/data/christmas.tsx#L69-L157) keeps to itself (`without`, `insertBack`, and the reorder-within-a-subset in `reorderXmas`) belong in [lib/list.ts](src/lib/list.ts) next to `patch`, `insertAt` and `orderBy`.
   - That data module also builds toast JSX. Move its toasts into the view, and rename the file to `.ts`.
6. **Sync.** Ten `createSync`s each poll on their own (every 5, 15 or 30 minutes), and all of them refresh when the page becomes visible. The frame is always visible, so a change made on a phone can take up to 5 minutes to appear on the wall. Either option below leaves `createSync` unchanged:
   - **(a) S to M:** a single `GET /api/versions` returning a counter per kind of data (bumped by each write), polled every 15 to 30 seconds. Only kinds that changed reload. Adding ETags to the GET endpoints would also let unchanged reloads skip the parse and compare.
   - **(b) M to L:** a Durable Object that the Worker notifies after each write. It sends `{ kind }` to every open page over hibernating WebSockets, and each page calls that sync's `refresh()`. Changes would show on the frame immediately.
7. **Search.** Adding a new kind of result means editing `searchIndex` ([data/search.ts:113](src/data/search.ts#L113)), two switches in SearchSheet ([`openResult`](src/views/search/SearchSheet.tsx#L174) and [`lookOf`](src/views/search/SearchSheet.tsx#L428)) and sometimes `QUICK_ADDS`. A registry such as `KINDS = { task: { label, index, look, open }, … }` keeps each kind in one place, and SearchSheet would import the registry instead of 15 separate view modules.
8. **Dates.** There are three representations: `Date` objects, `'YYYY-MM-DD'` strings and `'HH:MM'` strings. They are spread over four modules:
   - [lib/dates.ts](src/lib/dates.ts) does date maths;
   - [lib/days.ts](src/lib/days.ts) formats day strings;
   - [lib/fmt.ts](src/lib/fmt.ts) formats Dates;
   - [lib/repeat.ts](src/lib/repeat.ts#L46-L63) holds the day-string maths (`dayOf`, `shiftDay`, `dayDiff`, `weekdayOf`, `mondayOf`, `isDay`), which even the Worker imports from there.

   There are local copies too: [AddEventSheet.tsx:138-143](src/views/calendar/AddEventSheet.tsx#L138-L143) (`hhmm`, `minutesOf`, `fromMinutes`, `at`) and [worker/push.ts:197](worker/push.ts#L197) (`minutesOf`). I'd use `lib/day.ts` for day strings, `lib/time.ts` for `'HH:MM'` and `lib/fmt.ts` for all wording, leaving `repeat.ts` with only the repeat rules. Temporal can come later (§2.3).
9. **`useData`'s food-aliases exception** ([store.ts:14-29](src/data/store.ts#L14-L29)). The name matching reads aliases from outside the store, so `useData` has to know which keys depend on them. Pass `foodAliases` to the matching functions explicitly (`Pick<Data, … | 'foodAliases'>`) and the exception disappears.
10. **Class names.** 104 class names are built by joining strings, for example `'chip' + (on ? ' is-on' : '') + (className ? ' ' + className : '')`, and 5 more use `.filter(Boolean).join(' ')`. A one-line `cx(...classes)` helper in `ui/` would make them all read the same way. The `clsx` package isn't needed.
11. **Import order.** Biome's `organizeImports` is turned off ([biome.jsonc:24](biome.jsonc#L24)), so import order varies from file to file; [Calendar.tsx](src/views/calendar/Calendar.tsx#L1-L26), for example, starts with `tappable` and reaches React fourth. Turn it on and accept the one-time diff.

### 5.2 Worker

1. **Routing and validation.**
   - [index.ts](worker/index.ts#L174-L330) and the `kitchenRoute`, `christmasRoute` and `adminRoute` routers match 74 route patterns by hand.
   - [api.ts](src/data/api.ts) restates every one of those paths across 91 client methods.
   - Handlers check request bodies by hand: `readJson<{ id?: unknown; … }>` appears 23 times and `typeof x !== 'string'` 27 times.

   **Suggestion (L):** Hono with `@hono/valibot-validator`, starting with the lists router to see how it feels.
   - Routes are declared once.
   - Request bodies are checked by schemas, and their types are inferred from them.
   - The device-cookie and same-origin checks become middleware.
   - Hono's typed client (`hc<AppType>`) can replace api.ts's hand-written paths.

   On 2026-12-01 this was left open with "Hono if routes get unwieldy". At about 75 routes, I think it has got there. One caveat: the typed client only infers JSON and text responses, which is fine since your 204s carry no body.

   **If you'd rather not add a dependency,** three small helpers cover most of the repetition:
   - a typed `batchAll<[A, B]>()` removes the 13 `results as unknown as Row[]` casts;
   - `insertLast()` covers the 10 `COALESCE(MAX(position), 0) + 1` inserts;
   - an `isUnique(e)` check replaces the 7 `String(e).includes('UNIQUE')` catches.
2. **The widget copies the Tasks screen (S, and the best value in this report).**
   - [worker/widget.ts:48-50](worker/widget.ts#L48-L50) copies `visible` and `doneLast` from [views/tasks/settings.ts:83-96](src/views/tasks/settings.ts#L83-L96). A third `doneLast` is in [data/select.ts](src/data/select.ts).
   - [`note()`](worker/widget.ts#L79-L91) works out each row's subtitle again instead of sharing the code in PersonList.

   Move `split`, `doneLast` and a `taskNote` function into [src/data/tasks.ts](src/data/tasks.ts), which the Worker already imports, so the widget can't drift from the screen.
3. **Smaller client repeats.** In api.ts, `knownPhotos` and `reorderPhotos` ([api.ts:111-127](src/data/api.ts#L111-L127)) rebuild the JSON request that `send()` already makes. `setRecipeImage` and `setGiftImage` are the same upload with different paths. Also, 16 getters have the shape `async (): Promise<T> => (await call(path)).json()`, which a `get<T>(path)` helper would shorten.

---

## 6. Duplicates at a glance

| What                                  | Copies                         | Where                                        | Fix                                                                                                  |
| ------------------------------------- | ------------------------------ | -------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `doneLast` and `visible`              | 3                              | settings.ts, widget.ts, select.ts            | One copy in `data/tasks.ts`                                                                          |
| A task row's subtitle                 | 2                              | widget.ts `note()`, PersonList               | `taskNote()` in `data/tasks.ts`                                                                      |
| Building a `RepeatEnd` from 3 states  | 2                              | TaskSheet, AddEventSheet                     | `RepeatEnds` takes and returns a `RepeatEnd`                                                         |
| "Just this one / all of them" confirm | 2                              | AddEventSheet `DeleteRepeating`, ScopeChoice | Use `openScopeChoice`                                                                                |
| `'HH:MM'` helpers                     | 3 places                       | AddEventSheet, worker/push.ts, lib/dates.ts  | `lib/time.ts`                                                                                        |
| base64url conversion                  | 4                              | auth, webpush, google, fcm                   | `toBase64` and `fromBase64`, or one helper                                                           |
| Check box                             | 5                              | §4.2                                         | `Check`                                                                                              |
| Toggle row or switch                  | 4                              | §4.2                                         | `ToggleRow`                                                                                          |
| `.delete` red text button             | 6                              | §4.2                                         | `.btn--destructive`                                                                                  |
| Error text, invalid field             | 7, 4                           | §4.2                                         | `.field-error`, `[aria-invalid]`                                                                     |
| Floating shadows                      | about 10 variants              | §4.1                                         | `--shadow-float`, `--shadow-drag`                                                                    |
| `--backdrop` gradient                 | 2                              | tokens.css                                   | Declare once                                                                                         |
| Gesture slop, axis lock and flick     | 6                              | §5.1                                         | `ui/drag.ts`                                                                                         |
| Undoing the stage scale               | 6                              | §3                                           | Disappears with §3                                                                                   |
| Class-name concatenation              | 104                            | everywhere                                   | `cx()`                                                                                               |
| `top/right/bottom/left: 0`            | 22                             | CSS                                          | `inset: 0`                                                                                           |
| `as unknown as` casts on D1 results   | 13                             | Worker                                       | A typed batch helper                                                                                 |
| UNIQUE-constraint catch               | 7                              | Worker                                       | `isUnique()` or Hono                                                                                 |
| Toast with a bold name and Undo       | 38 with Undo, 71 toasts in all | views and data                               | Optional `toastDid(verb, name, undo)`; only worth it if the wording should stay identical everywhere |

---

## 7. Comments

**Overall.** Comments make up 6% (views) to 17% (data) of lines. They almost all explain _why_, in the plain-sentence voice CLAUDE.md asks for, and very few narrate history ("this used to…"). Keep the style. What's worth changing:

- **Stale device facts.** These are the 25 lines in §2.2. They're the comments most likely to mislead, because they read as current limits.
- **Comments that go with their workaround.** The nesting rules in vite.config.ts and the button note in base.css should be deleted along with the code they explain.
- **File headers that read like specs.** The headers of [TaskSheet.tsx:1-7](src/views/tasks/TaskSheet.tsx#L1-L7), [AddEventSheet.tsx:1-9](src/views/calendar/AddEventSheet.tsx#L1-L9) and [SearchSheet.tsx:1-7](src/views/search/SearchSheet.tsx#L1-L7) describe what the JSX already shows, and they drift as features change. Keep a line or two on purpose, plus the rules that aren't obvious, such as "the title and emoji are always the task's".
- **Comments that restate code.** These are rare; for example `// Entry point.` in [main.tsx:1](src/main.tsx#L1).
- **A rule for CLAUDE.md:** a comment that names a device, a browser version or a bug should say when it can be deleted, for example "until the frame's WebView is at least X". That would have caught every item in §2.2.

---

## 8. Packages and assets

| Change                                                                  | For                                                                       | Notes                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Add `hono`, `valibot` and `@hono/valibot-validator`                     | Worker routing, validation and a typed client                             | See §5.2. Only Hono's small typed client (`hono/client`) would reach the app bundle, and only if you use it in place of api.ts                                                                                                                                                         |
| Switch exifr to its **lite** build: `import('exifr/dist/lite.esm.mjs')` | Reading a photo's date on upload ([upload.ts:68](src/data/upload.ts#L68)) | The full build is 73 KB (22 KB gzipped); lite is 45 KB (12 KB gzipped) and still reads JPEG and HEIC dates by tag name. Same package, different import                                                                                                                                 |
| **Done:** removed emoji-mart                                            | The emoji picker                                                          | Emoji now come from each device's own emoji keyboard through [EmojiField](src/ui/EmojiField.tsx): Gboard on the frame (checked over adb) and on the phone, the Character Viewer on the Mac. That dropped 430 KB of emoji data and 77 KB of code, and no replacement package was needed |
| Optimise [white-lotus.svg](src/assets/white-lotus.svg)                  | The rail and tab-bar logo                                                 | 35 KB, loaded on every start, for a 46 px mask: a 1200-unit viewBox with 3 to 5 decimal places. An SVG optimiser should cut it by half or more                                                                                                                                         |
| Re-encode [pet-sitter.jpg](src/assets/pet-sitter.jpg)                   | Pet-sitter mode                                                           | 687 KB at 1672×941; as WebP or AVIF it would be about 100 to 200 KB. Low priority, since it only loads in that mode                                                                                                                                                                    |

**No package needed:** `cx()` (instead of clsx), the gesture helper (instead of @use-gesture), Temporal (once the frame has 144), `Uint8Array.toBase64` and `Map.groupBy`.

**Keep:** React 19.3 with the React Compiler, lucide-react (tree-shaken), canvas-confetti, qrcode-generator (lazy-loaded), fast-xml-parser and entities (Worker only), the Fontsource variable fonts (unused language subsets never download) and Capacitor 8.

**Still rejected:** the 2026-12-01 decisions stand for TanStack Query, `@use-gesture/react`, `@dnd-kit`, `rrule`, `parse-ingredient`, uFuzzy and `jose`. I'd also avoid an ORM (Drizzle, Kysely): the SQL is short and readable, and a typed batch helper gives most of the benefit. Tailwind doesn't suit this app either; CSS modules with tokens are the better fit.

---

## 9. Tooling

- **TypeScript.** Raise `lib` in both tsconfigs ([tsconfig.json:4](tsconfig.json#L4), [worker/tsconfig.json:4](worker/tsconfig.json#L4)).
- **Biome.** Turn on `organizeImports` (§5.1).
- **Frame preview.** Point `npm run frame` and `npm run frame:shot` at the Chrome for Testing version that matches the frame's WebView, and change the user agent from the Skylight's to the Apolosign's.
- **CI.** Bump `actions/checkout` and `actions/setup-node` to their current major versions in both workflows.
- **Token check.** Add the token guard from §4.1 to `npm run check`.

---

## 10. Suggested order

1. **An afternoon:**
   - raise the build targets and TS `lib` (§2.1);
   - set `color-scheme`;
   - fix the stale comments;
   - prune the repo;
   - share the widget's Tasks logic;
   - add `cx()` and turn on `organizeImports`;
   - switch exifr to lite;
   - add the quick sheet fix (`role="dialog"` and `inert`).
2. **A few sessions:**
   - z-index, motion, elevation, ring and colour tokens;
   - `Check`, `ToggleRow`, `Field`, `.btn--destructive` and `.field-error`;
   - `RepeatEnds` taking a single value;
   - `DeleteRepeating` replaced by ScopeChoice;
   - the gesture helper.
3. **Experiments, then decisions:**
   - stage `zoom`, then decide on native 720;
   - sheets on `<dialog>` and menus on popovers;
   - `<Activity>`;
   - Hono and Valibot on one router;
   - the versions endpoint or Durable Object updates.
4. **Gradually:**
   - adopt the spacing scale file by file, ideally in the same pass as the native-720 frame;
   - adopt Temporal once the frame reports 144 or newer.

## What to keep as it is

- **`createSync`:** the ordered save queue, the hold-and-settle logic that stops a stale refresh overwriting a local change, and the kept copies with versioned keys. It's small and correct.
- **State:** the 45-line store and `useData`'s per-key selection.
- **Auth:** hashed device tokens, constant-time PIN comparison, and layered rate limits with the trade-off written down.
- **Discipline:** zero React Compiler skips, tests that run the Worker against a real local D1 and R2, and CLAUDE.md itself.
- **Shared list pieces:** SwipeRow, useHoldReorder, useListMotion and AddBar are used consistently across the list screens.

---

## Appendix: how these were measured

- **Checks:** `npm run check` took 6.2 seconds: typecheck, then Biome (300 files), Vitest (38 files, 220 tests) and knip, all passing.
- **Bundle:** from `dist/` built on 2026-12-08.
  - Main JS: 610 KB (201 KB gzipped). Main CSS: 162 KB (27 KB gzipped).
  - Emoji data: 429 KB. emoji-mart: 77 KB. exifr: 74 KB. qrcode: 21 KB. All four load lazily. (emoji-mart has since been removed.)
- **CSS targets:** a scratch script compiled every CSS file with Lightning CSS at Chrome 61 and at Chrome 140.
  - Chrome 61: 194.6 KB raw, 31.7 KB gzipped.
  - Chrome 140: 185.3 KB raw, 31.1 KB gzipped.
- **Token counts:** grep over the 53 tracked CSS files. Re-run the same commands to track progress, or add them to the token check in §4.1.

## Sources

- Temporal in Chrome 144: [Chrome 144 release notes](https://developer.chrome.com/release-notes/144), [web.dev, January 2026](https://web.dev/blog/web-platform-01-2026), [Socket](https://socket.dev/blog/temporal-api-ships-in-chrome-144-major-shift-for-javascript-date-handling)
- `Uint8Array` base64: [MDN toBase64](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Uint8Array/toBase64), [Chromium intent to ship](https://groups.google.com/a/chromium.org/g/blink-dev/c/yHjg1eo7FlY)
- `text-box`: [Chrome blog](https://developer.chrome.com/blog/css-text-box-trim), [MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/text-box)
- Dialog `closedby`: [New in Chrome 134](https://developer.chrome.com/blog/new-in-chrome-134), [Light-dismiss a dialog](https://developer.chrome.com/docs/modern-web-guidance/guides/ui-behaviors/light-dismiss-a-dialog), [MDN closedBy](https://developer.mozilla.org/docs/Web/API/HTMLDialogElement/closedBy)
- Scroll-state queries: [Chrome blog](https://developer.chrome.com/blog/css-scroll-state-queries)
- Relative colours: [Chrome blog](https://developer.chrome.com/blog/css-relative-color-syntax), [MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_colors/Relative_colors)
- CSS `zoom`: [MDN](https://developer.mozilla.org/docs/Web/CSS/zoom), [Chromium intent: standardized zoom](https://groups.google.com/a/chromium.org/g/blink-dev/c/W8j6RKDeRoM)
- React `<Activity>`: [React docs](https://react.dev/reference/react/Activity), [Next.js: preserving UI state](https://nextjs.org/docs/app/guides/preserving-ui-state)
- Hono RPC: [Hono docs](https://hono.dev/guides/rpc)
- Durable Object WebSockets: [Cloudflare docs](https://developers.cloudflare.com/durable-objects/best-practices/websockets), [hibernation example](https://developers.cloudflare.com/durable-objects/examples/websocket-hibernation-server)
- Frimousse: [site](https://frimousse.liveblocks.io/), [Liveblocks announcement](https://liveblocks.io/blog/weve-open-sourced-our-customizable-emoji-picker-for-react)
- exifr builds: [README](https://github.com/MikeKovarik/exifr)
