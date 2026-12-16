package com.piercefam.whitelotushq;

import android.app.Activity;
import android.app.Dialog;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.LauncherApps;
import android.content.pm.PackageManager;
import android.content.pm.ShortcutInfo;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffColorFilter;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Process;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import androidx.core.content.res.ResourcesCompat;
import java.util.ArrayList;
import java.util.List;

/**
 * Holding an app in the list: a sheet with the app's own shortcuts, its info page and Uninstall.
 * Android only shares shortcuts with whichever app is the home screen.
 */
final class AppMenu {

    private static final int MOST_SHORTCUTS = 5;

    private final Activity activity;
    private final HomeTheme theme;
    private final float dp;
    private final Dialog dialog;
    private final LinearLayout sheet;

    private AppMenu(Activity activity) {
        this.activity = activity;
        theme = HomeTheme.current(activity);
        dp = activity.getResources().getDisplayMetrics().density;
        dialog = new Dialog(activity);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);

        sheet = new LinearLayout(activity);
        sheet.setOrientation(LinearLayout.VERTICAL);
        sheet.setPadding(px(16), px(10), px(16), px(16));
        GradientDrawable back = new GradientDrawable();
        // Solid, unlike a card: it sits over the list
        back.setColor(theme.dark ? 0xFF222228 : 0xFFF2F4F8);
        back.setCornerRadius(px(26));
        sheet.setBackground(back);
    }

    static Dialog show(Activity activity, String pkg, String name, Drawable icon) {
        AppMenu menu = new AppMenu(activity);
        menu.fill(pkg, name, icon);
        return menu.open();
    }

    private void fill(String pkg, String name, Drawable icon) {
        TextView title = text(name, R.font.fraunces_semibold, 22);
        LinearLayout head = new LinearLayout(activity);
        head.setGravity(Gravity.CENTER_VERTICAL);
        head.setPadding(px(10), px(6), px(10), px(12));
        ImageView picture = new ImageView(activity);
        picture.setImageDrawable(icon);
        head.addView(picture, new LinearLayout.LayoutParams(px(40), px(40)));
        title.setPadding(px(14), 0, 0, 0);
        head.addView(title);
        sheet.addView(head);

        LauncherApps launcher = (LauncherApps) activity.getSystemService(Context.LAUNCHER_APPS_SERVICE);
        for (ShortcutInfo s : shortcuts(launcher, pkg)) {
            CharSequence label = s.getShortLabel() != null ? s.getShortLabel() : s.getLongLabel();
            Drawable picked = launcher.getShortcutIconDrawable(s, activity.getResources().getDisplayMetrics().densityDpi);
            row(String.valueOf(label), picked, false, () -> launcher.startShortcut(s, null, null));
        }

        List<String> dock = Dock.apps(activity);
        boolean pinned = dock.contains(pkg);
        row(pinned ? "Remove from home screen" : "Add to home screen", activity.getDrawable(R.drawable.ic_home_pin), true, () -> {
            if (pinned) dock.remove(pkg);
            else if (dock.size() < Dock.MOST) dock.add(pkg);
            else {
                Toast.makeText(activity, "The home screen holds " + Dock.MOST + " apps. Remove one first.", Toast.LENGTH_LONG).show();
                return;
            }
            Dock.save(activity, dock);
            if (activity instanceof LauncherActivity) ((LauncherActivity) activity).dockChanged();
        });

        Uri uri = Uri.fromParts("package", pkg, null);
        row("App info", activity.getDrawable(R.drawable.ic_home_settings), true, () ->
            activity.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, uri))
        );
        // Apps that came with the phone can't be uninstalled
        if (canUninstall(pkg)) {
            row("Uninstall", activity.getDrawable(R.drawable.ic_home_trash), true, () ->
                activity.startActivity(new Intent(Intent.ACTION_DELETE, uri))
            );
        }
    }

    private List<ShortcutInfo> shortcuts(LauncherApps launcher, String pkg) {
        List<ShortcutInfo> found = new ArrayList<>();
        // Shortcuts arrived in Android 7.1
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) return found;
        try {
            if (!launcher.hasShortcutHostPermission()) return found;
            LauncherApps.ShortcutQuery query = new LauncherApps.ShortcutQuery()
                .setPackage(pkg)
                .setQueryFlags(LauncherApps.ShortcutQuery.FLAG_MATCH_MANIFEST | LauncherApps.ShortcutQuery.FLAG_MATCH_DYNAMIC);
            List<ShortcutInfo> all = launcher.getShortcuts(query, Process.myUserHandle());
            if (all == null) return found;
            // The app's fixed ones first, each group in the app's own order
            all.sort((a, b) ->
                a.isDeclaredInManifest() != b.isDeclaredInManifest()
                    ? (a.isDeclaredInManifest() ? -1 : 1)
                    : a.getRank() - b.getRank()
            );
            for (ShortcutInfo s : all) {
                if (s.isEnabled() && found.size() < MOST_SHORTCUTS) found.add(s);
            }
        } catch (SecurityException | IllegalStateException e) {
            // Not the home screen any more, or the phone is still locked: just no shortcuts
        }
        return found;
    }

    private boolean canUninstall(String pkg) {
        try {
            int flags = activity.getPackageManager().getApplicationInfo(pkg, 0).flags;
            return (flags & ApplicationInfo.FLAG_SYSTEM) == 0 && !pkg.equals(activity.getPackageName());
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    private void row(String label, Drawable icon, boolean tinted, Runnable action) {
        LinearLayout row = new LinearLayout(activity);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(px(12), px(10), px(12), px(10));
        GradientDrawable card = new GradientDrawable();
        card.setColor(theme.card);
        card.setStroke(px(1), theme.edge);
        card.setCornerRadius(px(18));
        row.setBackground(card);

        ImageView picture = new ImageView(activity);
        picture.setImageDrawable(icon);
        if (tinted) picture.setColorFilter(new PorterDuffColorFilter(theme.ink, PorterDuff.Mode.SRC_IN));
        int inset = tinted ? px(5) : 0;
        picture.setPadding(inset, inset, inset, inset);
        row.addView(picture, new LinearLayout.LayoutParams(px(32), px(32)));
        TextView words = text(label, R.font.inter_medium, 16);
        words.setPadding(px(14), 0, 0, 0);
        row.addView(words);

        row.setOnClickListener(v -> {
            dialog.dismiss();
            try {
                action.run();
            } catch (RuntimeException e) {
                Toast.makeText(activity, "Couldn’t open " + label, Toast.LENGTH_SHORT).show();
            }
        });
        LinearLayout.LayoutParams size = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        size.topMargin = px(8);
        sheet.addView(row, size);
    }

    private Dialog open() {
        dialog.setContentView(sheet);
        Window window = dialog.getWindow();
        window.setBackgroundDrawable(new ColorDrawable(0));
        window.setGravity(Gravity.BOTTOM);
        dialog.show();
        window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        return dialog;
    }

    private TextView text(String words, int font, int sp) {
        TextView t = new TextView(activity);
        t.setText(words);
        t.setTextSize(sp);
        t.setTypeface(ResourcesCompat.getFont(activity, font));
        t.setTextColor(theme.ink);
        return t;
    }

    private int px(int size) {
        return (int) (size * dp);
    }
}
