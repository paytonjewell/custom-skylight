# White Lotus HQ (dashboard)

The family dashboard: React + TypeScript (Vite) in `src/`, a Cloudflare Worker with D1 and R2 in
`worker/`, deployed to https://home-dashboard.piercefam.workers.dev (behind a PIN). It runs full
screen on an Apolosign Calendar (Android 16) through the kiosk app in `kiosk/`, and as a phone web app.

## Commands

- `npm run dev`: usually **already running** on :5173. Check before starting another.
- `npm run check` before committing: typecheck, Biome (lint + format), tests and knip (unused
  code). `npm run lint:fix` formats and applies safe lint fixes. CI (`.github/workflows/dashboard.yml`)
  runs the same checks on every push.
- `npm run deploy`: builds, applies new migrations to the remote database, then deploys. For the dev
  server, apply them with `npm run db:migrate:local`.
- `npm run frame` / `npm run frame:shot -- out.png '#tasks' --js "<code>"`: see below.

## The frame

The kiosk draws the page with Android WebView 140 (it updates through the Play Store), full screen
at 1920×1080, density 240: the page sees 1280×720.

- Dev mode shows the app in a 1280×720 box, the frame's exact viewport (`?fit` turns it off).
- `npm run frame:shot` (headless screenshot, can run JS first) and `npm run frame` (a window) pose as
  the kiosk in Chrome at the frame's WebView version (`scripts/frame-browser.mjs`), which the build
  targets too (`vite.config.ts`): when the frame's WebView updates, raise both. Paint speed and touch
  quirks only show on the real frame (e.g. WebView cancels touches on `touch-action: none` surfaces:
  `ui/touchGuard.ts`).
- The real frame: `adb` over Wi-Fi (`~/Library/Android/sdk/platform-tools/adb`; find the port with
  `adb mdns services`; the kiosk turns Wireless debugging back on after every boot; if it still
  isn't listed, ask for it to be turned on, or for a new pairing code, in Developer options).
  Screenshot: `adb exec-out screencap -p`. Reload after a deploy:
  `adb shell am force-stop com.wesbos.homehq && adb shell am start -n com.wesbos.homehq/.MainActivity`.
- Kiosk changes need a rebuild and reinstall: `KIOSK_URL=https://home-dashboard.piercefam.workers.dev/`
  with JDK 17 (`/opt/homebrew/opt/openjdk@17`) and `ANDROID_HOME=~/Library/Android/sdk`, then
  `bash kiosk/build.sh` and `adb install -r kiosk/build/homehq.apk`.

## The phone app (Capacitor)

`android/` is a Capacitor shell that loads the live site (`server.url` in `capacitor.config.json`), so
web changes reach it with `npm run deploy`; only changes to `android/` or the config need a new APK.
Its WebView adds `WhiteLotusApp/` to the user agent, which keeps it out of `IS_KIOSK` (the frame is a
WebView too). `native/www/offline.html` shows when the site can't be reached.

- `npm run app` builds the signed `android/app/build/outputs/apk/release/app-release.apk`;
  `npm run app:install` also installs it over adb (set `ANDROID_SERIAL` when the frame is connected
  too). Uses Android Studio's bundled Java; Gradle is pinned to 9.5.x for it (see `scripts/app.sh`).
- Updates: pushing changes to `android/`, `native/` or the config runs `.github/workflows/android.yml`,
  which builds, signs and uploads the APK to the Worker (`worker/app.ts`, token `APP_UPLOAD_TOKEN`).
  The app compares its version (the git commit count) with `/api/app` and shows `UpdateBanner`.
- Every build must be signed with the one release key (`~/.android/white-lotus-release.jks`, password
  in the git-ignored `android/keystore.properties`; backed up in Proton Pass; GitHub secrets
  `ANDROID_KEYSTORE_*`). A build signed with any other key can't update installed apps.
- Reminders in the app come through Firebase Cloud Messaging, not Web Push: the app saves its FCM
  token in `push_subs` (`kind = 'app'`), `worker/fcm.ts` sends data-only messages (secret
  `FCM_SERVICE_ACCOUNT`), and `Reminders.java` draws them on a high-importance channel with Done.
  `android/app/google-services.json` is git-ignored (Actions secret `GOOGLE_SERVICES_JSON` on CI).
- The Tasks home screen widget (`TasksWidget.java`, set up in `TasksWidgetConfigure`) draws
  `GET /api/widget/tasks?person=` (`worker/widget.ts`, which works out the list with
  `src/data/tasks.ts`). Its colours mirror `css/tokens.css` (`res/values*/widget_colors.xml`, person
  tones in `TasksWidget.java`): keep them in step when the themes change. Fetches run as WorkManager
  jobs (`TasksWidgetWorker`): Android blocks a background app's network (and Battery Saver does too).
- Shares to the app (photos, links) arrive through `SharePlugin` → `src/app/share.ts`.
- Capacitor plugin objects answer to any method name, `then` included: never resolve a promise with
  one (wrap it in an object), or the promise never settles.
- The phone has two displays: `adb exec-out screencap -p -d <id>` (ids from
  `adb shell dumpsys SurfaceFlinger --display-id`).

## Data and settings

- Household settings start in Worker secrets (`worker/home.ts`; local copies in `.dev.vars`).
  `FAMILY` supplies profile IDs and defaults. Lotus search → Admin edits profile display names,
  colours and visibility, and manages registered devices. Existing IDs keep their assignments.
  Production secrets can't be read back. Change them with `wrangler secret put`, from the local
  value, only when asked.
- Refreshing local data from production: back up `.wrangler/state`, export with
  `wrangler d1 export --remote`, import locally, then **strip** the Google tokens in
  `google_accounts` and delete `push_subs`/`push_sent`, so local changes can't write to the real
  Google Calendar or notify phones. Keep the local `devices` rows (sign-ins). Copy R2 photos too.
- Never sign in to Google from the local app.

## Code

- Styles: CSS modules beside each component; theme tokens in `css/tokens.css`. Phone styles sit
  inside each rule under `:global(.phone) &`.
- Type sizes come from the scale in `css/tokens.css` (`--fs-2xs` … `--fs-5xl`); each token has a
  frame and a phone value, so a rule rarely needs its own phone size. Emoji in a tile use
  `--emoji-sm` … `--emoji-2xl`, and the clocks and temperatures `--num-xs` … `--num-xl`. No px font
  sizes (`check:css` enforces it). Add + buttons with `ui/Fab.tsx`.
- Buttons: `.btn` (with `--solid`, `--ghost`, `--danger`), and `.btn--sm`, the compact pill for a
  header or beside a field. Don't size a pill in a module.
- The other scales are in `css/tokens.css` too, and `npm run check:css` (part of `check`) holds the
  CSS to them:
  - Spacing (gap, padding, margin) up to 40px: 0, 1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32,
    36, 40. Bigger values are sizes. A value worked out from other sizes is a `calc()` of them
    (`calc(26px + 12px)`: a tick box and its gap).
  - Radii: `--r-2xs` … `--r-lg` (`--r` for cards, `--r-sm` for what sits inside one), 999px for
    pills, 50% for circles.
  - Layers: a z-index above 10 is a `--z-*` token (from `--z-float` up to `--z-drag`).
  - Not checked but there to use: shadows `--shadow-float` / `--shadow-drag` / `--shadow-fab`,
    outline rings `--ring` / `--ring-2` / `--ring-on` / `--ring-error`, and durations `--dur-fast`,
    `--dur`, `--dur-glide`, `--dur-sheet` with the `--ease-*` curves.
- Colours by role, as in iOS: text `--label` / `--label-2` / `--label-3` / `--label-4`; control
  fills `--fill` … `--fill-4`; dividers `var(--hair) solid var(--separator)` (a true hairline on
  phones), outlines `--separator-opaque`; `--action` for what's tapped that isn't a filled button
  (text buttons, links, the phone's bar buttons). (`--tint` is something else: the strength of
  person colours.) Fonts: Inter (optical sizes, all weights) and Fraunces; a rule that sets
  `font-family: var(--serif)` also sets `font-variation-settings: 'opsz' var(--serif-opsz)`.
- Screens: `PageHeader` (`ui/headers.tsx`) gives phones iOS's bar over a large title (`actions`
  go in the bar). A screen within a screen changes with a quick crossfade, `slide()` (`ui/slide.ts`), and
  registers Android's Back with `useBackStep` (`app/back.ts`).
- Comments explain why, in plain sentences; keep the style of the file you're in.
- Data: read it with `useData('tasks', 'taskDone')`, naming only the keys the component uses; helpers it's
  passed to take `Pick<Data, …>`. Each kind of data syncs through `createSync` (`src/data/sync.ts`);
  everything starts once from `src/app/start.ts`.
- React Compiler memoizes components, so there's no need for `useMemo`/`useCallback`. A component it
  can't compile is printed as `[react-compiler] skipped …` by the dev server and build: keep that at zero.
- Shared pieces live in `src/ui/` (`Chip`/`DateChip`, `EmojiTitle`, `EmojiField`, `Stepper`, `AddBar`,
  `SwipeRow`, `PersonPicker`, `SheetHeader`, `Tick`, `ToggleRow`…): reuse them rather than copying markup
  and CSS between sheets. A setting that's on or off is a `ToggleRow` (a switch); something to check
  off or pick is a `Tick`.
  A form's options sit under its title as pills (`ui/OptionBar.tsx`: icon + value once set, a grey
  name while unset), each opening its controls in one inline panel (Payton chose this over floating
  popovers); the task and event editors use it.
  Emoji come from the device's own emoji keyboard (`EmojiField`).
  Something tapped as a whole that holds buttons of its own gets `role="button" tabIndex={0}` and
  `tappable()` (`ui/tappable.ts`).
- Repeating tasks can change one occurrence on its own (`TaskChange`, D1 `task_changes`): skipped,
  moved to another day, or another person, part of the day, time or reminder (never the title or
  emoji). `dueItem`/`dueOn`/`nextDue` (`src/data/tasks.ts`) apply them, so pass `taskChanges` to every
  call; a row's `x.task` is the occurrence as it is that day, and the task itself is in `data.tasks`.
  Repeating Google events are edited or deleted one occurrence or the whole series (`series`).
- Search (the lotus, or Ctrl/Cmd+K): `data/search.ts` matches and ranks, `views/search/` shows the
  results and the add buttons (`quickAdd.tsx`). A new kind of data needs an entry in `searchIndex`
  (and its case in `lookOf` and `openResult`) to be found, and in `QUICK_ADDS` if it can be added.
- React Compiler drops a read whose value isn't used (`void el.offsetWidth`, to make the browser apply
  styles): put it in a plain function outside the component or hook.
- Dragging: `ui/useDragDrop.tsx` (drop onto targets) and `ui/useHoldReorder.ts` (reorder in place),
  both press-and-hold through `ui/hold.ts`. Swipe rows: `ui/SwipeRow.tsx` (actions per side). Every
  swipe reads the finger through `trackDrag` (`ui/drag.ts`): when a press becomes a drag, its one
  direction, distances in the element's own px (the frame's stage is zoomed), and flicks.
- Worker: answer with `json<T>()` / `bad()` / `done()` from `worker/http.ts`, naming the answer's type
  from `src/data/types.ts` (the app reads the same type); ids and other input checks are in
  `worker/validate.ts`; fetches to URLs from users go through `worker/outbound.ts`. Lists of values
  go to D1 as one JSON parameter (`json_each(?)`): D1 allows only 100 bound parameters.
- Tests (Vitest): `test/*.test.ts` run in Node (pure functions from `src/` and `worker/`);
  `test/worker/` runs the Worker itself against a real local D1 and R2 with the migrations applied.
