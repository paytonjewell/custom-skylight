package com.piercefam.whitelotushq;

import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Set;

/** The page's side of the home screen (src/app/launcher.ts) */
@CapacitorPlugin(name = "Launcher")
public class LauncherPlugin extends Plugin {

    /** Whether this page is the home screen, and whose must-dos lock the phone */
    @PluginMethod
    public void info(PluginCall call) {
        call.resolve(
            new JSObject()
                .put("launcher", getActivity() instanceof LauncherActivity)
                // This build has no bar of its own: the page draws it
                .put("pageBar", true)
                .put("person", Gate.person(getContext()))
        );
    }

    @PluginMethod
    public void openDrawer(PluginCall call) {
        boolean search = Boolean.TRUE.equals(call.getBoolean("search", false));
        if (getActivity() instanceof LauncherActivity) {
            getActivity().runOnUiThread(() -> ((LauncherActivity) getActivity()).openDrawer(search));
        }
        call.resolve();
    }

    @PluginMethod
    public void setPage(PluginCall call) {
        if (getActivity() instanceof LauncherActivity) {
            getActivity().runOnUiThread(() -> ((LauncherActivity) getActivity()).pageReady());
        }
        call.resolve();
    }

    /**
     * The home screen's own apps, without the blocked ones while must-dos are left. refresh: ask the
     * server first whether they still are.
     */
    @PluginMethod
    public void apps(PluginCall call) {
        boolean refresh = Boolean.TRUE.equals(call.getBoolean("refresh", false));
        new Thread(() -> {
            if (refresh) Gate.refresh(getContext());
            PackageManager pm = getContext().getPackageManager();
            Set<String> hidden = Gate.hidden(getContext());
            JSArray apps = new JSArray();
            for (String pkg : Dock.apps(getContext())) {
                if (hidden.contains(pkg)) continue;
                try {
                    ApplicationInfo app = pm.getApplicationInfo(pkg, 0);
                    apps.put(
                        new JSObject()
                            .put("id", pkg)
                            .put("name", pm.getApplicationLabel(app).toString())
                            .put("icon", GatePlugin.icon(pm.getApplicationIcon(app)))
                    );
                } catch (PackageManager.NameNotFoundException e) {
                    // Just uninstalled
                }
            }
            call.resolve(new JSObject().put("apps", apps));
        })
            .start();
    }

    @PluginMethod
    public void openApp(PluginCall call) {
        Intent open = getContext().getPackageManager().getLaunchIntentForPackage(call.getString("id", ""));
        if (open == null) {
            call.reject("That app isn't installed");
            return;
        }
        getContext().startActivity(open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED));
        call.resolve();
    }

    /** Holding one of the home screen's apps */
    @PluginMethod
    public void appMenu(PluginCall call) {
        String pkg = call.getString("id", "");
        if (getActivity() instanceof LauncherActivity) {
            getActivity().runOnUiThread(() -> ((LauncherActivity) getActivity()).appMenu(pkg));
        }
        call.resolve();
    }

    /** Which dashboard theme is on, for the app list to match */
    @PluginMethod
    public void setTheme(PluginCall call) {
        HomeTheme.remember(getContext(), call.getString("theme", "pastel"));
        call.resolve();
    }

    /** Android's "Home app" setting, to choose (or stop using) this home screen */
    @PluginMethod
    public void openHomeSettings(PluginCall call) {
        getContext().startActivity(new Intent(Settings.ACTION_HOME_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        call.resolve();
    }
}
