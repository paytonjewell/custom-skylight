package com.piercefam.whitelotushq;

import android.app.Activity;
import android.app.SearchManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.provider.Settings;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.BaseAdapter;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** The launcher's app list and search. Blocked apps aren't in it while must-do tasks are left. */
final class AppDrawer {

    /** One row: an app, a page of Android's settings, or a web search */
    private static final class Item {

        final String name;
        final Drawable icon;
        final Intent intent;
        final String pkg;

        Item(String name, Drawable icon, Intent intent, String pkg) {
            this.name = name;
            this.icon = icon;
            this.intent = intent;
            this.pkg = pkg;
        }
    }

    private static final String[][] SETTINGS = {
        { "Settings", Settings.ACTION_SETTINGS },
        { "Wi-Fi settings", Settings.ACTION_WIFI_SETTINGS },
        { "Bluetooth settings", Settings.ACTION_BLUETOOTH_SETTINGS },
        { "Display settings", Settings.ACTION_DISPLAY_SETTINGS },
        { "Sound settings", Settings.ACTION_SOUND_SETTINGS },
        { "Battery saver settings", Settings.ACTION_BATTERY_SAVER_SETTINGS },
        { "Location settings", Settings.ACTION_LOCATION_SOURCE_SETTINGS },
        { "Default apps and home screen settings", Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS },
    };

    private final Activity activity;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final LinearLayout root;
    private final EditText field;
    private final List<Item> apps = new ArrayList<>();
    private final List<Item> shown = new ArrayList<>();
    private final float dp;
    private Set<String> hidden = new HashSet<>();

    private final BaseAdapter adapter = new BaseAdapter() {
        @Override
        public int getCount() {
            return shown.size();
        }

        @Override
        public Object getItem(int i) {
            return shown.get(i);
        }

        @Override
        public long getItemId(int i) {
            return i;
        }

        @Override
        public View getView(int i, View old, ViewGroup parent) {
            LinearLayout row = old != null ? (LinearLayout) old : row();
            Item item = shown.get(i);
            ImageView icon = (ImageView) row.getChildAt(0);
            icon.setImageDrawable(item.icon);
            icon.setVisibility(item.icon == null ? View.INVISIBLE : View.VISIBLE);
            ((TextView) row.getChildAt(1)).setText(item.name);
            return row;
        }
    };

    AppDrawer(Activity activity) {
        this.activity = activity;
        dp = activity.getResources().getDisplayMetrics().density;

        root = new LinearLayout(activity);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(activity.getColor(R.color.hq_shell));
        root.setClickable(true);
        // Clear of the status bar, the gesture area and the keyboard
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            int top = insets.getSystemWindowInsetTop();
            v.setPadding(px(14), top + px(14), px(14), insets.getSystemWindowInsetBottom() + px(8));
            return insets;
        });
        root.setVisibility(View.GONE);

        field = new EditText(activity);
        field.setHint("Search apps and settings");
        field.setSingleLine(true);
        field.setImeOptions(EditorInfo.IME_ACTION_GO);
        field.setTextColor(activity.getColor(R.color.hq_ink));
        field.setHintTextColor(activity.getColor(R.color.hq_mute));
        field.setBackgroundResource(R.drawable.widget_card);
        field.setPadding(px(18), px(12), px(18), px(12));
        root.addView(field, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        ListView list = new ListView(activity);
        list.setDivider(null);
        list.setAdapter(adapter);
        list.setOnItemClickListener((parent, view, i, id) -> launch(shown.get(i)));
        // Hold an app for its info page (to uninstall it, or change what it may do)
        list.setOnItemLongClickListener((parent, view, i, id) -> {
            String pkg = shown.get(i).pkg;
            if (pkg == null) return false;
            Uri uri = Uri.fromParts("package", pkg, null);
            activity.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, uri));
            return true;
        });
        root.addView(list, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));

        field.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {}

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {
                filter();
            }

            @Override
            public void afterTextChanged(Editable s) {}
        });
        // The keyboard's Go opens the first match
        field.setOnEditorActionListener((v, action, event) -> {
            if (!shown.isEmpty()) launch(shown.get(0));
            return true;
        });
    }

    View view() {
        return root;
    }

    boolean isOpen() {
        return root.getVisibility() == View.VISIBLE;
    }

    void open(boolean search) {
        field.setText("");
        root.setVisibility(View.VISIBLE);
        root.bringToFront();
        root.requestApplyInsets();
        if (search) {
            field.requestFocus();
            field.post(() -> keyboard().showSoftInput(field, InputMethodManager.SHOW_IMPLICIT));
        } else {
            field.clearFocus();
        }
        // What's known now, straight away; then the server's answer, in case a task was just ticked off
        hidden = hiddenNow();
        load();
        filter();
        io.execute(() -> {
            Gate.refresh(activity);
            activity.runOnUiThread(() -> {
                hidden = hiddenNow();
                filter();
            });
        });
    }

    void close() {
        if (!isOpen()) return;
        keyboard().hideSoftInputFromWindow(field.getWindowToken(), 0);
        root.setVisibility(View.GONE);
    }

    private Set<String> hiddenNow() {
        boolean locked =
            !Gate.person(activity).isEmpty() &&
            Gate.prefs(activity).getBoolean("locked", false) &&
            !Gate.emergencyOpen(activity);
        return locked ? Gate.blocked(activity) : new HashSet<>();
    }

    private void load() {
        PackageManager pm = activity.getPackageManager();
        Intent launcher = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        apps.clear();
        for (ResolveInfo r : pm.queryIntentActivities(launcher, 0)) {
            Intent start = new Intent(launcher)
                .setClassName(r.activityInfo.packageName, r.activityInfo.name)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
            apps.add(new Item(r.loadLabel(pm).toString(), r.loadIcon(pm), start, r.activityInfo.packageName));
        }
        apps.sort((a, b) -> a.name.compareToIgnoreCase(b.name));
    }

    private void filter() {
        String query = field.getText().toString().trim();
        String q = query.toLowerCase();
        shown.clear();
        for (Item app : apps) {
            if (!hidden.contains(app.pkg) && app.name.toLowerCase().contains(q)) shown.add(app);
        }
        if (!q.isEmpty()) {
            for (String[] s : SETTINGS) {
                if (s[0].toLowerCase().contains(q)) shown.add(new Item(s[0], null, new Intent(s[1]), null));
            }
            // A web search could be a way into a blocked site, so it waits for the must-dos too
            if (hidden.isEmpty()) {
                Intent web = new Intent(Intent.ACTION_WEB_SEARCH).putExtra(SearchManager.QUERY, query);
                shown.add(new Item("Search the web for “" + query + "”", null, web, null));
            }
        }
        adapter.notifyDataSetChanged();
    }

    private void launch(Item item) {
        close();
        try {
            activity.startActivity(item.intent);
        } catch (ActivityNotFoundException | SecurityException e) {
            Toast.makeText(activity, "Couldn’t open " + item.name, Toast.LENGTH_SHORT).show();
        }
    }

    private LinearLayout row() {
        LinearLayout row = new LinearLayout(activity);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(px(6), px(8), px(6), px(8));
        row.addView(new ImageView(activity), new LinearLayout.LayoutParams(px(44), px(44)));
        TextView name = new TextView(activity);
        name.setTextSize(17);
        name.setTextColor(activity.getColor(R.color.hq_ink));
        name.setPadding(px(14), 0, 0, 0);
        row.addView(name);
        return row;
    }

    private InputMethodManager keyboard() {
        return (InputMethodManager) activity.getSystemService(Context.INPUT_METHOD_SERVICE);
    }

    private int px(int size) {
        return (int) (size * dp);
    }
}
