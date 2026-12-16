package com.piercefam.whitelotushq;

import android.content.Context;
import android.content.pm.PackageManager;
import android.provider.Telephony;
import android.telecom.TelecomManager;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** The apps kept on the home screen (LauncherPlugin.apps, and AppMenu's "Add to home screen") */
final class Dock {

    static final int MOST = 5;

    private Dock() {}

    /** Their package names, in order. Until changed: the dashboard, Slack, Messages and Phone. */
    static List<String> apps(Context ctx) {
        String saved = Gate.prefs(ctx).getString("dock", null);
        List<String> list = new ArrayList<>();
        if (saved != null) {
            if (!saved.isEmpty()) list.addAll(Arrays.asList(saved.split(",")));
        } else {
            TelecomManager phone = (TelecomManager) ctx.getSystemService(Context.TELECOM_SERVICE);
            list.add(ctx.getPackageName());
            list.add("com.Slack");
            list.add(Telephony.Sms.getDefaultSmsPackage(ctx));
            list.add(phone == null ? null : phone.getDefaultDialerPackage());
        }
        // Only what's on this phone and can be opened
        PackageManager pm = ctx.getPackageManager();
        list.removeIf(pkg -> pkg == null || pm.getLaunchIntentForPackage(pkg) == null);
        return list;
    }

    static void save(Context ctx, List<String> apps) {
        Gate.prefs(ctx).edit().putString("dock", String.join(",", apps)).apply();
    }
}
