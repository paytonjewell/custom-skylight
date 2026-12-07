package com.piercefam.whitelotushq;

import android.os.Build;
import android.view.HapticFeedbackConstants;
import android.view.View;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Short haptic taps for the web app (src/app/haptics.ts): checking something off, a full swipe
 * arming, picking a row up to drag it. Android's own haptic feedback rather than a vibration: the
 * crisp ticks the system UI uses, and they follow the phone's "touch feedback" setting. Needs no
 * permission.
 */
@CapacitorPlugin(name = "Haptics")
public class HapticsPlugin extends Plugin {

    @PluginMethod
    public void tap(PluginCall call) {
        final int effect = effectFor(call.getString("kind", "tick"));
        final View view = getBridge().getWebView();
        getActivity().runOnUiThread(() -> {
            view.performHapticFeedback(effect);
            call.resolve();
        });
    }

    private static int effectFor(String kind) {
        switch (kind) {
            case "confirm": // done: a checkmark
                return Build.VERSION.SDK_INT >= 30 ? HapticFeedbackConstants.CONFIRM : HapticFeedbackConstants.CONTEXT_CLICK;
            case "press": // picked up: a firm press
                return HapticFeedbackConstants.LONG_PRESS;
            default: // a light tick: a choice changing, a threshold crossed
                return Build.VERSION.SDK_INT >= 34 ? HapticFeedbackConstants.SEGMENT_TICK : HapticFeedbackConstants.CLOCK_TICK;
        }
    }
}
