package com.piercefam.whitelotushq;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.IOException;
import java.net.URLEncoder;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONException;
import org.json.JSONObject;

/** The focus lock's settings on this phone, and the server's last answer (worker/gate.ts) */
final class Gate {

    /** An emergency unlock starts after this long, so it can't be used on a whim... */
    static final long EMERGENCY_WAIT = 10 * 60 * 1000L;
    /** ...and lasts this long */
    static final long EMERGENCY_OPEN = 15 * 60 * 1000L;

    private Gate() {}

    static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences("focus-lock", Context.MODE_PRIVATE);
    }

    /** Whose must-do tasks lock this phone; "" when the lock is off */
    static String person(Context ctx) {
        return prefs(ctx).getString("person", "");
    }

    static Set<String> blocked(Context ctx) {
        return new HashSet<>(prefs(ctx).getStringSet("blocked", new HashSet<>()));
    }

    /** The blocked apps to leave out of the home screen right now, as of the server's last answer */
    static Set<String> hidden(Context ctx) {
        boolean locked = !person(ctx).isEmpty() && prefs(ctx).getBoolean("locked", false) && !emergencyOpen(ctx);
        return locked ? blocked(ctx) : new HashSet<>();
    }

    static boolean emergencyOpen(Context ctx) {
        long from = prefs(ctx).getLong("emergencyFrom", 0);
        long now = System.currentTimeMillis();
        return now >= from && now < from + EMERGENCY_OPEN;
    }

    /** Starts the wait, unless one is already waiting or open. Returns when it opens. */
    static long startEmergency(Context ctx) {
        long from = prefs(ctx).getLong("emergencyFrom", 0);
        long now = System.currentTimeMillis();
        if (now >= from + EMERGENCY_OPEN) {
            from = now + EMERGENCY_WAIT;
            prefs(ctx).edit().putLong("emergencyFrom", from).apply();
        }
        return from;
    }

    /**
     * Ask the server, off the main thread. When it can't be reached the last answer stands, so
     * turning off Wi-Fi doesn't unlock anything.
     */
    static boolean refresh(Context ctx) {
        String who = person(ctx);
        if (who.isEmpty()) return false;
        try {
            JSONObject answer = new JSONObject(Dashboard.get(ctx, "/api/gate?person=" + URLEncoder.encode(who, "UTF-8")));
            prefs(ctx).edit().putBoolean("locked", answer.getBoolean("locked")).apply();
        } catch (IOException | JSONException e) {
            // Keep the last answer
        }
        return prefs(ctx).getBoolean("locked", false);
    }
}
