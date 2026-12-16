package com.piercefam.whitelotushq;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.RadialGradient;
import android.graphics.Shader;
import android.graphics.drawable.Drawable;

/**
 * The dashboard's two themes (css/tokens.css), for the home screen's native parts. The page says which
 * is on (LauncherPlugin.setTheme) and it's remembered, so the app list matches it offline too.
 */
final class HomeTheme {

    final boolean dark;
    final int ink;
    final int mute;
    /** A card's glass, and the bright edge around it */
    final int card;
    final int edge;
    /** The round tile behind an icon */
    final int fill;

    private final int top;
    private final int bottom;
    /** How strong the colours in the backdrop are */
    private final float mesh;
    private final int[] people;

    private HomeTheme(boolean dark) {
        this.dark = dark;
        ink = dark ? 0xFFECEAE6 : 0xFF1F1E24;
        mute = dark ? 0x85ECEAE6 : 0x8C1F1E24;
        card = dark ? 0x0EFFFFFF : 0x94FFFFFF;
        edge = dark ? 0x12FFFFFF : 0xB3FFFFFF;
        fill = dark ? 0x14FFFFFF : 0x141E2A3C;
        top = dark ? 0xFF1B1B20 : 0xFFF4F6F9;
        bottom = dark ? 0xFF121215 : 0xFFE6EAEF;
        mesh = dark ? .2f : .42f;
        // --t1, --t3, --t2, --t4, --t0, in the backdrop's order
        people = dark
            ? new int[] { 0x7E6BB0, 0x5F89B5, 0xB06D88, 0x5E9873, 0xB98251 }
            : new int[] { 0xB9A6E8, 0x9EC5EC, 0xEFA9C3, 0xA8D8B5, 0xF5BE8C };
    }

    static HomeTheme current(Context ctx) {
        return new HomeTheme("dark".equals(Gate.prefs(ctx).getString("theme", "pastel")));
    }

    static void remember(Context ctx, String name) {
        Gate.prefs(ctx).edit().putString("theme", name).apply();
    }

    /** The page's backdrop: soft patches of the family's colours over a cool base (--backdrop) */
    Drawable backdrop() {
        // Each patch: width and height of its reach, then its middle, as shares of the screen
        float[][] patches = {
            { .60f, .55f, .06f, .08f },
            { .55f, .50f, .94f, .06f },
            { .60f, .60f, .90f, .96f },
            { .55f, .55f, .08f, .94f },
            { .45f, .45f, .52f, .48f },
        };
        return new Drawable() {
            private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.DITHER_FLAG);

            @Override
            public void draw(Canvas canvas) {
                float w = getBounds().width();
                float h = getBounds().height();
                paint.setShader(new LinearGradient(0, 0, w * .18f, h, top, bottom, Shader.TileMode.CLAMP));
                canvas.drawRect(getBounds(), paint);
                // Last first, as CSS stacks them
                for (int i = patches.length - 1; i >= 0; i--) {
                    float[] p = patches[i];
                    int alpha = Math.round(255 * mesh * (i == 4 ? .6f : 1));
                    RadialGradient glow = new RadialGradient(0, 0, 1, (alpha << 24) | people[i], people[i], Shader.TileMode.CLAMP);
                    Matrix place = new Matrix();
                    place.setScale(p[0] * w * .7f, p[1] * h * .7f);
                    place.postTranslate(p[2] * w, p[3] * h);
                    glow.setLocalMatrix(place);
                    paint.setShader(glow);
                    canvas.drawRect(getBounds(), paint);
                }
            }

            @Override
            public void setAlpha(int alpha) {}

            @Override
            public void setColorFilter(ColorFilter filter) {}

            @Override
            public int getOpacity() {
                return PixelFormat.OPAQUE;
            }
        };
    }
}
