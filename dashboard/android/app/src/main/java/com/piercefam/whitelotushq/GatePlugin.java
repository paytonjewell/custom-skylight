package com.piercefam.whitelotushq;

import android.app.AlertDialog;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

/** Settings' Focus lock card (src/views/settings/FocusLock.tsx) */
@CapacitorPlugin(name = "FocusLock")
public class GatePlugin extends Plugin {

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(current());
    }

    @PluginMethod
    public void setPerson(PluginCall call) {
        Gate.prefs(getContext()).edit().putString("person", call.getString("person", "")).remove("locked").apply();
        call.resolve(current());
    }

    /** A list of the phone's apps to tick */
    @PluginMethod
    public void pickApps(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            PackageManager pm = getContext().getPackageManager();
            Intent launcher = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
            // By name; this app and Settings can't be blocked, or there'd be no way back
            Map<String, String> apps = new TreeMap<>();
            for (ResolveInfo r : pm.queryIntentActivities(launcher, 0)) {
                String pkg = r.activityInfo.packageName;
                if (pkg.equals(getContext().getPackageName()) || pkg.equals("com.android.settings")) continue;
                apps.put(r.loadLabel(pm).toString().toLowerCase() + " " + pkg, pkg);
            }
            List<String> packages = new ArrayList<>(apps.values());
            CharSequence[] names = new CharSequence[packages.size()];
            boolean[] ticked = new boolean[packages.size()];
            Set<String> chosen = Gate.blocked(getContext());
            for (int i = 0; i < packages.size(); i++) {
                try {
                    names[i] = pm.getApplicationLabel(pm.getApplicationInfo(packages.get(i), 0));
                } catch (PackageManager.NameNotFoundException e) {
                    names[i] = packages.get(i);
                }
                ticked[i] = chosen.contains(packages.get(i));
            }
            new AlertDialog.Builder(getActivity())
                .setTitle("Apps to block")
                .setMultiChoiceItems(names, ticked, (dialog, i, on) -> ticked[i] = on)
                .setPositiveButton("Save", (dialog, which) -> {
                    Set<String> next = new HashSet<>();
                    for (int i = 0; i < ticked.length; i++) if (ticked[i]) next.add(packages.get(i));
                    Gate.prefs(getContext()).edit().putStringSet("blocked", next).apply();
                    call.resolve(current());
                })
                .setNegativeButton("Cancel", (dialog, which) -> call.resolve(current()))
                .setOnCancelListener(dialog -> call.resolve(current()))
                .show();
        });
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
