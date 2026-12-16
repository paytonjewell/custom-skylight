package com.piercefam.whitelotushq;

import android.app.Activity;
import android.app.Dialog;
import android.app.SearchManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffColorFilter;
import android.graphics.Rect;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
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
import androidx.core.content.res.ResourcesCompat;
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
    private final TextView title;
    private final LinearLayout search;
    private final ImageView searchIcon;
    private HomeTheme theme;
    private Dialog menu;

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
            boolean isApp = item.pkg != null;
            icon.setImageDrawable(item.icon);
            // Settings and the web search: a line icon on a round tile, as tasks have
            icon.setBackground(isApp ? null : box(theme.fill, 0, 22));
            icon.setColorFilter(isApp ? null : new PorterDuffColorFilter(theme.ink, PorterDuff.Mode.SRC_IN));
            int inset = isApp ? 0 : px(11);
            icon.setPadding(inset, inset, inset, inset);
            TextView name = (TextView) row.getChildAt(1);
            name.setText(item.name);
            name.setTextColor(theme.ink);
            row.setBackground(box(theme.card, theme.edge, 18));
            return row;
        }
    };

    AppDrawer(Activity activity) {
        this.activity = activity;
        dp = activity.getResources().getDisplayMetrics().density;

        root = new LinearLayout(activity);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setClickable(true);
        // Clear of the status bar, the gesture area and the keyboard
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            int top = insets.getSystemWindowInsetTop();
            v.setPadding(px(16), top + px(14), px(16), v.getPaddingBottom());
            return insets;
        });
        // Room for the keyboard or navigation bar only where they really cover the list: the window
        // may already have been resized for them, and padding for the keyboard again left a blank half
        root.getViewTreeObserver().addOnGlobalLayoutListener(() -> {
            if (!isOpen()) return;
            Rect visible = new Rect();
            root.getWindowVisibleDisplayFrame(visible);
            int[] at = new int[2];
            root.getLocationOnScreen(at);
            int bottom = Math.max(0, at[1] + root.getHeight() - visible.bottom) + px(8);
            if (bottom != root.getPaddingBottom()) {
                root.setPadding(root.getPaddingLeft(), root.getPaddingTop(), root.getPaddingRight(), bottom);
            }
        });
        root.setVisibility(View.GONE);

        title = new TextView(activity);
        title.setText("Apps");
        title.setTextSize(34);
        title.setTypeface(ResourcesCompat.getFont(activity, R.font.fraunces_semibold));
        title.setPadding(0, 0, 0, px(12));
        root.addView(title);

        search = new LinearLayout(activity);
        search.setGravity(Gravity.CENTER_VERTICAL);
        search.setPadding(px(18), 0, px(10), 0);
        searchIcon = new ImageView(activity);
        searchIcon.setImageResource(R.drawable.ic_home_search);
        search.addView(searchIcon, new LinearLayout.LayoutParams(px(20), px(20)));

        field = new EditText(activity);
        field.setTypeface(ResourcesCompat.getFont(activity, R.font.inter_regular));
        field.setTextSize(16);
        field.setHint("Search apps and settings");
        field.setSingleLine(true);
        field.setImeOptions(EditorInfo.IME_ACTION_GO);
        field.setBackground(null);
        field.setPadding(px(12), px(14), px(8), px(14));
        search.addView(field, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        LinearLayout.LayoutParams searchSize = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        searchSize.bottomMargin = px(12);
        root.addView(search, searchSize);

        ListView list = new ListView(activity);
        list.setDivider(new ColorDrawable(0));
        list.setDividerHeight(px(8));
        list.setSelector(new ColorDrawable(0));
        list.setVerticalScrollBarEnabled(false);
        list.setAdapter(adapter);
        list.setOnItemClickListener((parent, view, i, id) -> launch(shown.get(i)));
        // Hold an app for its shortcuts, App info and Uninstall (AppMenu)
        list.setOnItemLongClickListener((parent, view, i, id) -> {
            Item item = shown.get(i);
            if (item.pkg == null) return false;
            keyboard().hideSoftInputFromWindow(field.getWindowToken(), 0);
            menu = AppMenu.show(activity, item.pkg, item.name, item.icon);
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
        paint();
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

    /** The theme the dashboard is in now */
    private void paint() {
        theme = HomeTheme.current(activity);
        root.setBackground(theme.backdrop());
        title.setTextColor(theme.ink);
        search.setBackground(box(theme.card, theme.edge, 26));
        searchIcon.setColorFilter(theme.mute);
        field.setTextColor(theme.ink);
        field.setHintTextColor(theme.mute);
    }

    private GradientDrawable box(int colour, int edge, int radius) {
        GradientDrawable box = new GradientDrawable();
        box.setColor(colour);
        box.setCornerRadius(px(radius));
        if (edge != 0) box.setStroke(px(1), edge);
        return box;
    }

    /** Back from somewhere else: an app may have been uninstalled */
    void reload() {
        if (!isOpen()) return;
        load();
        filter();
    }

    void close() {
        if (menu != null) menu.dismiss();
        menu = null;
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
                if (!s[0].toLowerCase().contains(q)) continue;
                shown.add(new Item(s[0], activity.getDrawable(R.drawable.ic_home_settings), new Intent(s[1]), null));
            }
            // A web search could be a way into a blocked site, so it waits for the must-dos too
            if (hidden.isEmpty()) {
                Intent web = new Intent(Intent.ACTION_WEB_SEARCH).putExtra(SearchManager.QUERY, query);
                Drawable globe = activity.getDrawable(R.drawable.ic_home_web);
                shown.add(new Item("Search the web for “" + query + "”", globe, web, null));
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
        row.setPadding(px(14), px(10), px(14), px(10));
        row.addView(new ImageView(activity), new LinearLayout.LayoutParams(px(44), px(44)));
        TextView name = new TextView(activity);
        name.setTextSize(17);
        name.setTypeface(ResourcesCompat.getFont(activity, R.font.inter_medium));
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
