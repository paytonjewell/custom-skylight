// What's running the page, from its user agent. Kept apart from layout.ts (which starts watching the
// screen as soon as it's loaded), so plain modules such as haptics.ts can ask without that.

/** The phone app (Capacitor, dashboard/android) marks its user agent (appendUserAgent in capacitor.config.json) */
export const IS_APP = /WhiteLotusApp\//.test(navigator.userAgent);

/**
 * The frame's kiosk app is an Android WebView; its user agent says "wv". The phone app is a WebView
 * too, so it's left out and gets the usual phone treatment.
 */
export const IS_KIOSK = /; wv\)/.test(navigator.userAgent) && !IS_APP;
