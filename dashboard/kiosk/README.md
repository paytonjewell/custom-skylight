# White Lotus HQ kiosk

The Android app that shows the dashboard full screen on the wall tablet (an Apolosign Calendar,
Android 16). It's the tablet's Home app, so the tablet boots straight into the dashboard. Building,
installing and reaching the tablet over adb are in [../CLAUDE.md](../CLAUDE.md) ("The frame").

## Controls

Hold two fingers still on the dashboard for 1.5 seconds to open the native controls: **Open launcher**
(another Home app, else Android Settings), **Android settings**, **Wi-Fi settings**, **Reload dashboard**
and **Back to dashboard**.

## Options

Each option is a launch of the kiosk with an extra:

```sh
adb shell am start -n com.wesbos.homehq/.MainActivity <extra>
```

All but `debug` are saved and apply at every launch; the same extra with `false` turns one off.

| Extra | What it does |
|---|---|
| `--es url https://…/` | The page to show. Until one is saved, the kiosk opens the `KIOSK_URL` it was built with. Pages other apps open in it (a sign-in) aren't saved |
| `--ez home true` | Offers the kiosk as a Home app. Then make it the Home app with `adb shell cmd package set-home-activity com.wesbos.homehq/.Home`, and wait about 30 seconds before rebooting: Android saves the choice a few seconds later. To undo, pick another Home app in Settings, then `--ez home false` |
| `--ez boot true` | Instead of being Home: open the kiosk once Android has booted. Also needs `adb shell appops set com.wesbos.homehq SYSTEM_ALERT_WINDOW allow` |
| `--ez adb_wifi true` | Turns Wireless debugging back on whenever the kiosk starts and Wi-Fi connects (Android turns it off at every boot). Needs `adb shell pm grant com.wesbos.homehq android.permission.WRITE_SECURE_SETTINGS`, USB debugging left on and the computer already paired. The port changes every boot: `adb mdns services` |
| `--ez debug true` | WebView remote debugging (DevTools over `adb forward`), for this launch only |
| `--ez menu_button true` | A one-tap Menu button (72×48 dp, bottom left) that opens the controls |
| `--ez bootanim_exit true` | Clears a vendor boot animation that stays over the kiosk. Only works where SELinux is permissive |

## What the kiosk does for the page

- **Sign-in.** The Worker asks a new device for the dashboard PIN once. The kiosk writes the cookie to disk
  as soon as the page loads, so the tablet stays signed in through restarts and power cuts.
- **Brightness.** `window.HomeHQ.setBrightness(level)`: `0` turns this window's backlight to the panel's
  lowest, `-1` hands it back to the system (the dashboard's sleep hours). It resets whenever a page starts
  loading.
- **When the dashboard can't load,** its own screen replaces WebView's error page (which would show the
  URL). With no Wi-Fi it offers Wi-Fi settings. A Wi-Fi sign-in page (captive portal) opens with a bar
  above it. Certificate errors are never bypassed; a date error shows "Setting the clock…" and, with the
  `WRITE_SECURE_SETTINGS` grant, asks Android for network time again. It retries every 5 seconds, and at
  once when Wi-Fi connects or the clock changes.
- **Pausing.** While Settings or another app is open, page timers and retries pause; coming back resumes
  without reloading a dashboard that's working.
- **Navigation buttons.** For tablets without Android's navigation bar: turn on **White Lotus HQ
  navigation** in Settings → Accessibility for floating **Back** and **Dashboard** buttons outside the
  kiosk. With the `WRITE_SECURE_SETTINGS` grant, the kiosk turns the service back on if Android drops it.
- **A page in the APK.** Building with `KIOSK_SITE=<folder with an index.html>` bundles a static site,
  served at `http://127.0.0.1:8765/` with no server.

## Build and test

`bash kiosk/build.sh` (from `dashboard/`) builds `kiosk/build/homehq.apk` without Gradle. It needs JDK 17,
Android build-tools 34 and platform 34, and takes `KIOSK_URL` (the address to open by default). The
exact command for the tablet is in [../CLAUDE.md](../CLAUDE.md).

Host-only checks, which need Python 3 and a JDK (from `dashboard/`):

```sh
python3 kiosk/test-navigation.py
python3 kiosk/test-lifecycle.py
```

They compile the real navigation-repair and lifecycle methods against Android fakes; they don't prove
anything about a device. The kiosk targets Android 9 (SDK 28) and still installs on Android 6.
