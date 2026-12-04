package com.piercefam.whitelotushq;

import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.TextUtils;
import android.view.LayoutInflater;
import android.view.View;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.core.content.res.ResourcesCompat;
import androidx.core.view.WindowCompat;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Setting up a Tasks widget (TasksWidget.java), when it's added, and again from "reconfigure" when
 * it's held: whose tasks it shows, which sections and which tasks (all, to do or done, as the Tasks
 * screen's settings), and how solid its background is (with a preview over a stand-in wallpaper).
 * People come from the dashboard (GET /api/family), like everywhere else.
 */
public class TasksWidgetConfigure extends AppCompatActivity {

    private int widgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
    private String picked;
    private LinearLayout peopleBox;
    private LinearLayout sectionsBox;
    private LinearLayout showBox;
    /** Ticked sections; null is all of them (as the Tasks screen saves it) */
    private List<String> sections;
    private String show;
    private TextView status;
    private Button save;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        // Backing out leaves no half-set-up widget
        setResult(RESULT_CANCELED);
        Bundle extras = getIntent().getExtras();
        if (extras != null) widgetId = extras.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }
        setContentView(R.layout.activity_widget_setup);
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView()).setAppearanceLightStatusBars(!night);

        SharedPreferences prefs = TasksWidget.prefs(this);
        picked = prefs.getString("person_" + widgetId, null);
        boolean editing = picked != null;
        peopleBox = findViewById(R.id.setup_people);
        status = findViewById(R.id.setup_status);
        save = findViewById(R.id.setup_save);
        save.setText(editing ? "Save" : "Add widget");
        save.setOnClickListener(v -> finishSetup());

        sections = TasksWidget.sections(prefs, widgetId);
        show = prefs.getString("show_" + widgetId, "all");
        sectionsBox = findViewById(R.id.setup_sections);
        showBox = findViewById(R.id.setup_show);
        for (String[] s : TasksWidget.SECTIONS) addSection(s[0], s[1]);
        refreshSections();
        for (String[] s : TasksWidget.SHOWS) addShow(s[0], s[1]);
        refreshShow();

        SeekBar opacity = findViewById(R.id.setup_opacity);
        ImageView previewBg = findViewById(R.id.setup_preview_bg);
        TextView opacityLabel = findViewById(R.id.setup_opacity_label);
        opacity.setOnSeekBarChangeListener(
            new SeekBar.OnSeekBarChangeListener() {
                @Override
                public void onProgressChanged(SeekBar s, int value, boolean fromUser) {
                    previewBg.setImageAlpha(Math.round(value * 2.55f));
                    opacityLabel.setText(value == 100 ? "Solid" : value == 0 ? "No background" : value + "%");
                }

                @Override
                public void onStartTrackingTouch(SeekBar s) {}

                @Override
                public void onStopTrackingTouch(SeekBar s) {}
            }
        );
        opacity.setProgress(prefs.getInt("opacity_" + widgetId, 100));
        // setProgress doesn't call the listener when the value is already the default
        previewBg.setImageAlpha(Math.round(opacity.getProgress() * 2.55f));
        opacityLabel.setText(opacity.getProgress() == 100 ? "Solid" : opacity.getProgress() + "%");

        loadPeople();
    }

    private void loadPeople() {
        new Thread(() -> {
            try {
                JSONArray family = new JSONArray(Dashboard.get(this, "/api/family"));
                runOnUiThread(() -> showPeople(family));
            } catch (Exception e) {
                String why = "signed out".equals(e.getMessage())
                    ? "Open White Lotus HQ and sign in first, then add the widget again."
                    : "Can’t reach the dashboard. Check the connection and try again.";
                runOnUiThread(() -> status.setText(why));
            }
        }).start();
    }

    /** Everyone with tasks, then Anyone (as the Tasks screen's columns) */
    private void showPeople(JSONArray family) {
        status.setVisibility(View.GONE);
        peopleBox.removeAllViews();
        for (int i = 0; i < family.length(); i++) {
            JSONObject p = family.optJSONObject(i);
            if (p == null || !p.optBoolean("tasks", true)) continue;
            addPerson(p.optString("id"), p.optString("name"), p.optInt("tone", 0));
        }
        addPerson("any", "Anyone", 0);
        refreshPicked();
    }

    private void addPerson(String id, String name, int tone) {
        View row = LayoutInflater.from(this).inflate(R.layout.widget_setup_person, peopleBox, false);
        row.setTag(id);
        TextView avatar = row.findViewById(R.id.person_avatar);
        avatar.setText(name.isEmpty() ? "" : name.substring(0, 1).toUpperCase(Locale.ROOT));
        avatar.setTextColor(TasksWidget.toneInk(this, tone));
        GradientDrawable circle = (GradientDrawable) avatar.getBackground().mutate();
        circle.setColor(TasksWidget.tone(this, tone));
        ((TextView) row.findViewById(R.id.person_name)).setText(name);
        row.setOnClickListener(v -> {
            picked = id;
            refreshPicked();
        });
        peopleBox.addView(row);
    }

    private void refreshPicked() {
        boolean any = false;
        for (int i = 0; i < peopleBox.getChildCount(); i++) {
            View row = peopleBox.getChildAt(i);
            boolean on = row.getTag().equals(picked);
            any |= on;
            row.setBackgroundResource(on ? R.drawable.widget_card_selected : R.drawable.widget_card);
            row.findViewById(R.id.person_check).setVisibility(on ? View.VISIBLE : View.INVISIBLE);
        }
        save.setEnabled(any);
    }

    private void addSection(String id, String label) {
        View row = LayoutInflater.from(this).inflate(R.layout.widget_setup_option, sectionsBox, false);
        row.setTag(id);
        ((TextView) row.findViewById(R.id.option_name)).setText(label);
        row.setOnClickListener(v -> {
            // As the Tasks screen's toggles: none or all ticked means all
            List<String> on = new ArrayList<>(sections != null ? sections : allSections());
            if (on.contains(id)) on.remove(id);
            else on.add(id);
            if (on.isEmpty() || on.size() == TasksWidget.SECTIONS.length) sections = null;
            else {
                // Kept in the usual order
                List<String> ordered = new ArrayList<>();
                for (String s : allSections()) if (on.contains(s)) ordered.add(s);
                sections = ordered;
            }
            refreshSections();
        });
        sectionsBox.addView(row);
    }

    private static List<String> allSections() {
        List<String> all = new ArrayList<>();
        for (String[] s : TasksWidget.SECTIONS) all.add(s[0]);
        return all;
    }

    private void refreshSections() {
        for (int i = 0; i < sectionsBox.getChildCount(); i++) {
            View row = sectionsBox.getChildAt(i);
            boolean on = sections == null || sections.contains((String) row.getTag());
            row.findViewById(R.id.option_check).setVisibility(on ? View.VISIBLE : View.INVISIBLE);
        }
    }

    /** One segment of All / To do / Done */
    private void addShow(String id, String label) {
        TextView seg = new TextView(this);
        seg.setTag(id);
        seg.setText(label);
        seg.setGravity(android.view.Gravity.CENTER);
        seg.setTextSize(15);
        seg.setTypeface(ResourcesCompat.getFont(this, R.font.inter_medium));
        seg.setLayoutParams(new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1));
        seg.setOnClickListener(v -> {
            show = id;
            refreshShow();
        });
        showBox.addView(seg);
    }

    private void refreshShow() {
        for (int i = 0; i < showBox.getChildCount(); i++) {
            TextView seg = (TextView) showBox.getChildAt(i);
            boolean on = seg.getTag().equals(show);
            seg.setBackgroundResource(on ? R.drawable.widget_seg_on : 0);
            seg.setTextColor(ContextCompat.getColor(this, on ? R.color.hq_ink : R.color.hq_ink_2));
            seg.setElevation(on ? 2 * getResources().getDisplayMetrics().density : 0);
        }
    }

    private void finishSetup() {
        int opacity = ((SeekBar) findViewById(R.id.setup_opacity)).getProgress();
        TasksWidget.prefs(this)
            .edit()
            .putString("person_" + widgetId, picked)
            .putInt("opacity_" + widgetId, opacity)
            .putString("sections_" + widgetId, sections == null ? "" : TextUtils.join(",", sections))
            .putString("show_" + widgetId, show)
            .remove("cache_" + widgetId)
            .commit();
        AppWidgetManager mgr = AppWidgetManager.getInstance(this);
        new Thread(() -> TasksWidget.refresh(getApplicationContext(), mgr, widgetId)).start();
        setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId));
        finish();
    }
}
