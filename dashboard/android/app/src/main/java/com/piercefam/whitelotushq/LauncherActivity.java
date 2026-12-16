package com.piercefam.whitelotushq;

import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.view.MotionEvent;
import android.widget.FrameLayout;
import androidx.activity.OnBackPressedCallback;

/**
 * The phone's home screen: the dashboard itself (News, Tasks, Calendar, with a bar it draws:
 * src/app/Navigation.tsx), with the app list and search (AppDrawer) on top. The list is native, so apps
 * still open when the dashboard can't be reached.
 */
public class LauncherActivity extends MainActivity {

    private AppDrawer drawer;
    /** Whether the dashboard has started, and so is watching for swipes itself */
    private boolean pageReady;
    private float downX;
    private float downY;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        FrameLayout content = (FrameLayout) findViewById(android.R.id.content);
        drawer = new AppDrawer(this);
        content.addView(drawer.view());

        // Back closes the app list, then steps back in the page; a home screen never closes
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (drawer.isOpen()) drawer.close();
                else run("window.appBack && window.appBack()");
            }
        });
    }

    /** The home button or gesture while already here: back to today's tasks */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        // Capacitor also calls this from inside super.onCreate, before there's an app list to close
        if (drawer != null && intent.hasCategory(Intent.CATEGORY_HOME)) {
            drawer.close();
            run("window.launcherHome && window.launcherHome()");
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        if (drawer != null) drawer.reload();
        // An app may have been unblocked or uninstalled since
        dockChanged();
    }

    /** Tell the page to ask for the home screen's apps again */
    void dockChanged() {
        run("window.launcherApps && window.launcherApps()");
    }

    void appMenu(String pkg) {
        PackageManager pm = getPackageManager();
        try {
            ApplicationInfo app = pm.getApplicationInfo(pkg, 0);
            AppMenu.show(this, pkg, pm.getApplicationLabel(app).toString(), pm.getApplicationIcon(app));
        } catch (PackageManager.NameNotFoundException e) {
            dockChanged();
        }
    }

    @Override
    public void onStop() {
        super.onStop();
        // Coming back from an app lands on the home screen, not the list it was opened from
        drawer.close();
    }

    void openDrawer(boolean search) {
        drawer.open(search);
    }

    void pageReady() {
        pageReady = true;
    }

    /**
     * Swiping up or down opens the app list or search. The dashboard does that itself; this covers when it can't: still
     * loading, signed out, or showing the offline page.
     */
    @Override
    public boolean dispatchTouchEvent(MotionEvent e) {
        if (e.getActionMasked() == MotionEvent.ACTION_DOWN) {
            downX = e.getX();
            downY = e.getY();
        } else if (e.getActionMasked() == MotionEvent.ACTION_UP && drawer != null && !drawer.isOpen() && !pageWorks()) {
            // Up for the app list, down for search, as on the dashboard
            float up = downY - e.getY();
            float enough = 80 * getResources().getDisplayMetrics().density;
            if (Math.abs(up) > enough && Math.abs(up) > Math.abs(e.getX() - downX)) drawer.open(up < 0);
        }
        return super.dispatchTouchEvent(e);
    }

    private boolean pageWorks() {
        if (!pageReady || getBridge() == null) return false;
        String url = getBridge().getWebView().getUrl();
        return url != null && !url.contains("offline.html");
    }

    private void run(String script) {
        if (getBridge() != null) getBridge().getWebView().evaluateJavascript(script, null);
    }
}
