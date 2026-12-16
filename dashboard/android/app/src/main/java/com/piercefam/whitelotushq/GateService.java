package com.piercefam.whitelotushq;

import android.accessibilityservice.AccessibilityService;
import android.os.Handler;
import android.os.Looper;
import android.view.accessibility.AccessibilityEvent;
import android.widget.Toast;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Sends the phone to the home screen when a blocked app comes up while must-do tasks are left. An
 * accessibility service because that's the only way Android lets one app see another one open. It
 * only reads which app is in front, never what's on the screen.
 */
public class GateService extends AccessibilityService {

    /** How often to ask again while a blocked app stays open */
    private static final long RECHECK = 60 * 1000L;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Runnable recheck = this::check;
    private String front = "";

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        CharSequence pkg = event.getPackageName();
        if (pkg == null) return;
        String next = pkg.toString();
        // The keyboard and the notification shade don't mean the app underneath was left
        if (next.equals("com.android.systemui") || next.contains("inputmethod") || next.contains("honeyboard")) return;
        if (next.equals(front)) return;
        front = next;
        check();
    }

    /** Asks each time, so ticking off the last task opens things straight away */
    private void check() {
        main.removeCallbacks(recheck);
        String app = front;
        if (!Gate.blocked(this).contains(app)) return;
        io.execute(() -> {
            boolean locked = Gate.refresh(this) && !Gate.emergencyOpen(this);
            main.post(() -> {
                if (!app.equals(front)) return;
                if (!locked) {
                    main.postDelayed(recheck, RECHECK);
                    return;
                }
                front = "";
                performGlobalAction(GLOBAL_ACTION_HOME);
                Toast.makeText(this, "Finish your must-do tasks first", Toast.LENGTH_LONG).show();
            });
        });
    }

    @Override
    public void onInterrupt() {}

    @Override
    public void onDestroy() {
        main.removeCallbacks(recheck);
        io.shutdown();
        super.onDestroy();
    }
}
