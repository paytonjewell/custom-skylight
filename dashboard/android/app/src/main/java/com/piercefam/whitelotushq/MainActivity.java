package com.piercefam.whitelotushq;

import android.os.Bundle;
import android.webkit.CookieManager;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // The app's own plugins, registered before the bridge starts
        registerPlugin(AppUpdatePlugin.class);
        registerPlugin(ReminderPlugin.class);
        registerPlugin(SharePlugin.class);
        registerPlugin(WidgetPlugin.class);
        registerPlugin(HapticsPlugin.class);
        registerPlugin(GatePlugin.class);
        // Here rather than in LauncherActivity: the settings card opens "Home app" from the ordinary app
        registerPlugin(LauncherPlugin.class);
        super.onCreate(savedInstanceState);

        // Back (the button or the edge swipe) goes back a step in the web app (src/app/back.ts): closes
        // the open sheet, leaves a screen within a screen, or returns to Today. Only when there's no
        // step left (or the page can't answer, e.g. offline) does the app go to the background.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() == null) {
                    moveTaskToBack(true);
                    return;
                }
                getBridge().getWebView().evaluateJavascript(
                    "typeof window.appBack === 'function' && window.appBack() === true",
                    (handled) -> {
                        if (!"true".equals(handled)) moveTaskToBack(true);
                    }
                );
            }
        });
    }

    @Override
    public void onPause() {
        super.onPause();
        // The WebView writes cookies to disk only now and then. Write them now, so the PIN sign-in
        // (the hq_device cookie) isn't lost if Android closes the app soon after signing in.
        CookieManager.getInstance().flush();
    }
}
