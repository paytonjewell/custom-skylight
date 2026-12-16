package com.piercefam.whitelotushq;

import android.content.Intent;
import android.os.Bundle;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.activity.OnBackPressedCallback;

/**
 * The phone's home screen: the dashboard itself (News, Tasks, Calendar) over a bar of its own, with
 * the app list and search (AppDrawer) on top. The bar and the list are native, so apps still open when
 * the dashboard can't be reached.
 */
public class LauncherActivity extends MainActivity {

    private static final String[][] PAGES = { { "news", "News" }, { "tasks", "Tasks" }, { "calendar", "Calendar" } };

    private final TextView[] tabs = new TextView[PAGES.length];
    private AppDrawer drawer;
    private int page = 1;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Before super: the bridge's plugins, MainActivity's included, must be set up first
        registerPlugin(LauncherPlugin.class);
        super.onCreate(savedInstanceState);

        float dp = getResources().getDisplayMetrics().density;
        int barHeight = (int) (92 * dp);
        FrameLayout content = (FrameLayout) findViewById(android.R.id.content);
        // The page stops above the bar
        View web = content.getChildAt(0);
        FrameLayout.LayoutParams webSize = (FrameLayout.LayoutParams) web.getLayoutParams();
        webSize.bottomMargin = barHeight;
        web.setLayoutParams(webSize);

        View bar = bar(dp);
        content.addView(bar, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, barHeight, Gravity.BOTTOM));
        // Taller by the gesture area or navigation buttons under it
        bar.setOnApplyWindowInsetsListener((v, insets) -> {
            int under = insets.getStableInsetBottom();
            v.setPadding(0, 0, 0, under);
            v.getLayoutParams().height = barHeight + under;
            // With the keyboard up the bar steps aside, so there's no gap between it and what's typed
            boolean typing = insets.getSystemWindowInsetBottom() - under > 100 * dp;
            v.setVisibility(typing ? View.INVISIBLE : View.VISIBLE);
            webSize.bottomMargin = typing ? 0 : barHeight + under;
            v.requestLayout();
            web.requestLayout();
            return insets;
        });
        drawer = new AppDrawer(this);
        content.addView(drawer.view());
        show(page);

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
        if (intent.hasCategory(Intent.CATEGORY_HOME)) {
            drawer.close();
            run("window.launcherHome && window.launcherHome()");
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

    /** The page the dashboard is showing, so the bar can mark it */
    void setPage(String view) {
        for (int i = 0; i < PAGES.length; i++) if (PAGES[i][0].equals(view)) page = i;
        show(page);
    }

    private void show(int current) {
        for (int i = 0; i < tabs.length; i++) {
            tabs[i].setAlpha(i == current ? 1f : 0.45f);
        }
    }

    private void goTo(int next) {
        if (next < 0 || next >= PAGES.length) return;
        page = next;
        show(page);
        run("window.launcherGo && window.launcherGo('" + PAGES[next][0] + "')");
    }

    private void run(String script) {
        if (getBridge() != null) getBridge().getWebView().evaluateJavascript(script, null);
    }

    /** The bar: a handle and search above, the three pages below. Swipe it up for apps, sideways for pages. */
    private View bar(float dp) {
        LinearLayout bar = new SwipeBar(this, dp);
        bar.setOrientation(LinearLayout.VERTICAL);
        bar.setBackgroundColor(getColor(R.color.hq_shell));

        TextView search = text("⌃  Apps and search", 15, dp);
        search.setAlpha(0.6f);
        search.setOnClickListener(v -> drawer.open(false));
        bar.addView(search, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, (int) (36 * dp)));

        LinearLayout row = new LinearLayout(this);
        for (int i = 0; i < PAGES.length; i++) {
            int at = i;
            tabs[i] = text(PAGES[i][1], 16, dp);
            tabs[i].setOnClickListener(v -> goTo(at));
            row.addView(tabs[i], new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1));
        }
        bar.addView(row, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, (int) (48 * dp)));
        return bar;
    }

    private TextView text(String words, int sp, float dp) {
        TextView t = new TextView(this);
        t.setText(words);
        t.setTextSize(sp);
        t.setGravity(Gravity.CENTER);
        t.setTextColor(getColor(R.color.hq_ink));
        return t;
    }

    /** Takes over a touch on the bar once it has moved far enough to be a swipe rather than a tap */
    private class SwipeBar extends LinearLayout {

        private final float slop;
        private float x;
        private float y;

        SwipeBar(android.content.Context ctx, float dp) {
            super(ctx);
            slop = 24 * dp;
        }

        @Override
        public boolean onInterceptTouchEvent(MotionEvent e) {
            if (e.getActionMasked() == MotionEvent.ACTION_DOWN) {
                x = e.getX();
                y = e.getY();
            }
            return (
                e.getActionMasked() == MotionEvent.ACTION_MOVE &&
                (Math.abs(e.getX() - x) > slop || y - e.getY() > slop)
            );
        }

        @Override
        public boolean onTouchEvent(MotionEvent e) {
            if (e.getActionMasked() == MotionEvent.ACTION_DOWN) {
                x = e.getX();
                y = e.getY();
            } else if (e.getActionMasked() == MotionEvent.ACTION_UP) {
                float dx = e.getX() - x;
                float up = y - e.getY();
                if (up > slop && up > Math.abs(dx)) drawer.open(false);
                else if (Math.abs(dx) > slop) goTo(page + (dx < 0 ? 1 : -1));
            }
            return true;
        }
    }
}
