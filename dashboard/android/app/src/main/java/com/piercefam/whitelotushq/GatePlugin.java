package com.piercefam.whitelotushq;

import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.provider.Settings;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONException;

/** Settings' Focus lock card (src/views/settings/FocusLock.tsx) */
@CapacitorPlugin(name = "FocusLock")
public class GatePlugin extends Plugin {

    private static final int ICON_PX = 96;

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(current());
    }

    @PluginMethod
    public void setPerson(PluginCall call) {
        Gate.prefs(getContext()).edit().putString("person", call.getString("person", "")).remove("locked").apply();
        call.resolve(current());
    }

    /** The phone's apps with their icons, and which are blocked, for the picker (AppPickerSheet.tsx) */
    @PluginMethod
    public void listApps(PluginCall call) {
        PackageManager pm = getContext().getPackageManager();
        Intent launcher = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        Set<String> seen = new HashSet<>();
        // This app and Settings can't be blocked, or there'd be no way back
        seen.add(getContext().getPackageName());
        seen.add("com.android.settings");
        JSArray apps = new JSArray();
        for (ResolveInfo r : pm.queryIntentActivities(launcher, 0)) {
            String pkg = r.activityInfo.packageName;
            if (!seen.add(pkg)) continue;
            apps.put(
                new JSObject().put("id", pkg).put("name", r.loadLabel(pm).toString()).put("icon", icon(r.loadIcon(pm)))
            );
        }
        call.resolve(new JSObject().put("apps", apps).put("blocked", new JSArray(Gate.blocked(getContext()))));
    }

    @PluginMethod
    public void setApps(PluginCall call) {
        JSArray ids = call.getArray("apps");
        if (ids == null) {
            call.reject("Expected apps");
            return;
        }
        try {
            Set<String> next = new HashSet<>(ids.<String>toList());
            Gate.prefs(getContext()).edit().putStringSet("blocked", next).apply();
            call.resolve(current());
        } catch (JSONException e) {
            call.reject("Expected apps");
        }
    }

    /** An app's icon as a small picture the web page can show */
    private static String icon(Drawable drawable) {
        Bitmap bitmap = Bitmap.createBitmap(ICON_PX, ICON_PX, Bitmap.Config.ARGB_8888);
        drawable.setBounds(0, 0, ICON_PX, ICON_PX);
        drawable.draw(new Canvas(bitmap));
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        bitmap.compress(Bitmap.CompressFormat.PNG, 100, out);
        return "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        getContext().startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        call.resolve();
    }

    @PluginMethod
    public void emergency(PluginCall call) {
        call.resolve(new JSObject().put("opensAt", Gate.startEmergency(getContext())));
    }

    private JSObject current() {
        String enabled = Settings.Secure.getString(
            getContext().getContentResolver(),
            Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
        );
        String mine = new ComponentName(getContext(), GateService.class).flattenToString();
        return new JSObject()
            .put("person", Gate.person(getContext()))
            .put("apps", Gate.blocked(getContext()).size())
            .put("allowed", enabled != null && enabled.contains(mine));
    }
}
