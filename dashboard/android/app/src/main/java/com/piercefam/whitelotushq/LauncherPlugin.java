package com.piercefam.whitelotushq;

import android.content.Intent;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** The page's side of the home screen (src/app/launcher.ts) */
@CapacitorPlugin(name = "Launcher")
public class LauncherPlugin extends Plugin {

    /** Whether this page is the home screen, and whose must-dos lock the phone */
    @PluginMethod
    public void info(PluginCall call) {
        call.resolve(
            new JSObject()
                .put("launcher", getActivity() instanceof LauncherActivity)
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
        String view = call.getString("view", "");
        if (getActivity() instanceof LauncherActivity) {
            getActivity().runOnUiThread(() -> ((LauncherActivity) getActivity()).setPage(view));
        }
        call.resolve();
    }

    /** Android's "Home app" setting, to choose (or stop using) this home screen */
    @PluginMethod
    public void openHomeSettings(PluginCall call) {
        getContext().startActivity(new Intent(Settings.ACTION_HOME_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        call.resolve();
    }
}
