package fr.amnconseil.dzmeteo;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Widget écran d'accueil, 3 tailles selon la hauteur choisie :
 * petit (température, ciel, min/max), moyen (+ 5 prochaines heures), grand (+ 5 jours).
 * Fond aux couleurs du temps qu'il fait, bandeau si une vigilance est en cours.
 */
public class DzMeteoWidget extends AppWidgetProvider {

    private static final String DEFAULT_API = "https://meteo.amn-conseil.fr";
    private static final int[] H_HOUR = {R.id.h_hour_0, R.id.h_hour_1, R.id.h_hour_2, R.id.h_hour_3, R.id.h_hour_4};
    private static final int[] H_ICON = {R.id.h_icon_0, R.id.h_icon_1, R.id.h_icon_2, R.id.h_icon_3, R.id.h_icon_4};
    private static final int[] H_TEMP = {R.id.h_temp_0, R.id.h_temp_1, R.id.h_temp_2, R.id.h_temp_3, R.id.h_temp_4};
    private static final int[] D_NAME = {R.id.d_name_0, R.id.d_name_1, R.id.d_name_2, R.id.d_name_3, R.id.d_name_4};
    private static final int[] D_ICON = {R.id.d_icon_0, R.id.d_icon_1, R.id.d_icon_2, R.id.d_icon_3, R.id.d_icon_4};
    private static final int[] D_RAIN = {R.id.d_rain_0, R.id.d_rain_1, R.id.d_rain_2, R.id.d_rain_3, R.id.d_rain_4};
    private static final int[] D_TEMP = {R.id.d_temp_0, R.id.d_temp_1, R.id.d_temp_2, R.id.d_temp_3, R.id.d_temp_4};

    public static void requestUpdate(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, DzMeteoWidget.class));
        if (ids.length == 0) return;
        Intent i = new Intent(ctx, DzMeteoWidget.class);
        i.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
        i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
        ctx.sendBroadcast(i);
    }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        refresh(ctx, mgr, ids);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context ctx, AppWidgetManager mgr, int id, Bundle opts) {
        refresh(ctx, mgr, new int[]{id});
    }

    private void refresh(Context ctx, AppWidgetManager mgr, int[] ids) {
        final PendingResult pending = goAsync();
        final Context app = ctx.getApplicationContext();
        new Thread(() -> {
            try {
                JSONObject data = fetch(app);
                for (int id : ids) {
                    Bundle o = mgr.getAppWidgetOptions(id);
                    int h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 110);
                    mgr.updateAppWidget(id, build(app, data, h));
                }
            } finally {
                pending.finish();
            }
        }).start();
    }

    /** Une seule requête réseau pour tous les widgets. Renvoie null si hors ligne. */
    private static JSONObject fetch(Context ctx) {
        SharedPreferences prefs = ctx.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE);
        String raw = prefs.getString("widget_city", null);
        if (raw == null) return null;
        try {
            JSONObject city = new JSONObject(raw);
            String api = city.optString("api", DEFAULT_API);
            if (!api.startsWith("http")) api = DEFAULT_API;
            HttpURLConnection c = (HttpURLConnection) new URL(api + "/api/widget?lat=" + city.getDouble("lat") + "&lon=" + city.getDouble("lon")).openConnection();
            c.setConnectTimeout(10000);
            c.setReadTimeout(15000);
            StringBuilder sb = new StringBuilder();
            try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"))) {
                String line;
                while ((line = r.readLine()) != null) sb.append(line);
            } finally {
                c.disconnect();
            }
            JSONObject w = new JSONObject(sb.toString());
            w.put("_city", city.getString("name"));
            // dernière réponse gardée pour un affichage hors ligne
            prefs.edit().putString("widget_last", w.toString()).apply();
            return w;
        } catch (Exception e) {
            try {
                String lastJson = prefs.getString("widget_last", null);
                return lastJson == null ? null : new JSONObject(lastJson).put("_offline", true);
            } catch (Exception ignored) { return null; }
        }
    }

    private static RemoteViews build(Context ctx, JSONObject w, int minHeightDp) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.dz_meteo_widget);
        Intent open = new Intent(ctx, MainActivity.class);
        v.setOnClickPendingIntent(R.id.w_root, PendingIntent.getActivity(ctx, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        if (w == null) {
            v.setTextViewText(R.id.w_cond, "Ouvrez l'appli pour choisir une ville");
            return v;
        }
        int code = w.optInt("code", 2);
        String time = w.optString("time", "");
        boolean night = isNight(time);
        v.setInt(R.id.w_root, "setBackgroundResource", background(code, night));
        v.setTextViewText(R.id.w_city, w.optString("_city", "DZ Météo"));
        v.setTextViewText(R.id.w_temp, Math.round(w.optDouble("temp", 0)) + "°");
        v.setTextViewText(R.id.w_icon, icon(code, night));
        v.setTextViewText(R.id.w_cond, label(code) + (w.optBoolean("_offline") ? " · hors ligne" : ""));
        v.setTextViewText(R.id.w_minmax, "↓ " + Math.round(w.optDouble("tmin", 0)) + "°  ↑ " + Math.round(w.optDouble("tmax", 0)) + "°");
        int prob = w.optInt("prob", 0);
        v.setTextViewText(R.id.w_rain, prob > 0 ? "💧 " + prob + "%" : "");
        v.setTextViewText(R.id.w_time, new SimpleDateFormat("HH:mm", Locale.FRANCE).format(new Date()));

        // Bandeau de vigilance
        JSONArray alerts = w.optJSONArray("alerts");
        if (alerts != null && alerts.length() > 0) {
            JSONObject a = alerts.optJSONObject(0);
            v.setViewVisibility(R.id.w_alert, View.VISIBLE);
            v.setTextViewText(R.id.w_alert, "⚠ " + a.optString("title") + " · vigilance " + a.optString("level"));
        } else v.setViewVisibility(R.id.w_alert, View.GONE);

        // Moyen : prochaines heures
        boolean medium = minHeightDp >= 150, large = minHeightDp >= 260;
        v.setViewVisibility(R.id.w_hours, medium ? View.VISIBLE : View.GONE);
        JSONArray hours = w.optJSONArray("hours");
        if (medium && hours != null) {
            for (int i = 0; i < 5 && i < hours.length(); i++) {
                JSONObject h = hours.optJSONObject(i);
                v.setTextViewText(H_HOUR[i], h.optString("h") + "h");
                v.setTextViewText(H_ICON[i], icon(h.optInt("c"), isNight("T" + h.optString("h"))));
                v.setTextViewText(H_TEMP[i], h.optInt("t") + "°");
            }
        }
        // Grand : 5 jours
        v.setViewVisibility(R.id.w_days, large ? View.VISIBLE : View.GONE);
        JSONArray days = w.optJSONArray("days");
        if (large && days != null) {
            SimpleDateFormat in = new SimpleDateFormat("yyyy-MM-dd", Locale.FRANCE), out = new SimpleDateFormat("EEE d", Locale.FRANCE);
            for (int i = 0; i < 5 && i < days.length(); i++) {
                JSONObject d = days.optJSONObject(i);
                String name;
                try { name = i == 0 ? "Aujourd'hui" : out.format(in.parse(d.optString("d"))); } catch (Exception e) { name = d.optString("d"); }
                v.setTextViewText(D_NAME[i], name);
                v.setTextViewText(D_ICON[i], icon(d.optInt("c"), false));
                int p = d.optInt("p");
                v.setTextViewText(D_RAIN[i], p >= 20 ? p + "%" : "");
                v.setTextViewText(D_TEMP[i], d.optInt("lo") + "° / " + d.optInt("hi") + "°");
            }
        }
        return v;
    }

    private static boolean isNight(String iso) {
        int i = iso.indexOf('T');
        if (i < 0 || iso.length() < i + 3) return false;
        try { int h = Integer.parseInt(iso.substring(i + 1, i + 3)); return h >= 19 || h < 7; } catch (Exception e) { return false; }
    }

    private static int background(int c, boolean night) {
        if (c >= 95) return R.drawable.widget_bg_storm;
        if ((c >= 71 && c <= 77) || c == 85 || c == 86) return R.drawable.widget_bg_snow;
        if (c >= 51) return R.drawable.widget_bg_rain;
        if (c == 45 || c == 48) return R.drawable.widget_bg_fog;
        if (c == 3) return R.drawable.widget_bg_cloud;
        return night ? R.drawable.widget_bg_night : R.drawable.widget_bg_clear;
    }

    private static String icon(int c, boolean night) {
        if (c == 0) return night ? "🌙" : "☀️";
        if (c == 1) return night ? "🌙" : "🌤️";
        if (c == 2) return night ? "☁️" : "⛅";
        if (c == 3) return "☁️";
        if (c == 45 || c == 48) return "🌫️";
        if (c >= 95) return "⛈️";
        if ((c >= 71 && c <= 77) || c == 85 || c == 86) return "🌨️";
        if (c == 51 || c == 53 || c == 61 || c == 80) return "🌦️";
        return "🌧️";
    }

    private static String label(int c) {
        if (c == 0) return "Ciel dégagé";
        if (c == 1) return "Peu nuageux";
        if (c == 2) return "Partiellement nuageux";
        if (c == 3) return "Couvert";
        if (c == 45 || c == 48) return "Brouillard";
        if (c >= 95) return "Orage";
        if ((c >= 71 && c <= 77) || c == 85 || c == 86) return "Neige";
        if (c >= 51 && c <= 57) return "Bruine";
        if (c >= 80) return "Averses";
        return "Pluie";
    }
}
