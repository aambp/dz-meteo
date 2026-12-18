package fr.amnconseil.dzmeteo;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Widget écran d'accueil : ville choisie dans l'appli, température, ciel, min/max, pluie. */
public class DzMeteoWidget extends AppWidgetProvider {

    private static final String DEFAULT_API = "https://meteo.amn-conseil.fr";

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
        final PendingResult pending = goAsync();
        final Context app = ctx.getApplicationContext();
        new Thread(() -> {
            try {
                RemoteViews v = build(app);
                for (int id : ids) mgr.updateAppWidget(id, v);
            } finally {
                pending.finish();
            }
        }).start();
    }

    private static RemoteViews build(Context ctx) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.dz_meteo_widget);
        Intent open = new Intent(ctx, MainActivity.class);
        v.setOnClickPendingIntent(R.id.w_root, PendingIntent.getActivity(ctx, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));

        SharedPreferences prefs = ctx.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE);
        String raw = prefs.getString("widget_city", null);
        if (raw == null) {
            v.setTextViewText(R.id.w_city, "DZ Météo");
            v.setTextViewText(R.id.w_cond, "Ouvrez l'appli pour choisir une ville");
            return v;
        }
        try {
            JSONObject city = new JSONObject(raw);
            String api = city.optString("api", DEFAULT_API);
            if (!api.startsWith("http")) api = DEFAULT_API;
            v.setTextViewText(R.id.w_city, city.getString("name"));

            URL url = new URL(api + "/api/widget?lat=" + city.getDouble("lat") + "&lon=" + city.getDouble("lon"));
            HttpURLConnection c = (HttpURLConnection) url.openConnection();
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
            int code = w.optInt("code", 2);
            v.setTextViewText(R.id.w_temp, Math.round(w.optDouble("temp", 0)) + "°");
            v.setTextViewText(R.id.w_icon, icon(code));
            v.setTextViewText(R.id.w_cond, label(code));
            v.setTextViewText(R.id.w_minmax, "↓ " + Math.round(w.optDouble("tmin", 0)) + "°  ↑ " + Math.round(w.optDouble("tmax", 0)) + "°");
            int prob = w.optInt("prob", 0);
            v.setTextViewText(R.id.w_rain, prob > 0 ? "💧 " + prob + "%" : "");
            v.setTextViewText(R.id.w_time, new SimpleDateFormat("HH:mm", Locale.FRANCE).format(new Date()));
        } catch (Exception e) {
            v.setTextViewText(R.id.w_cond, "Hors ligne");
        }
        return v;
    }

    private static String icon(int c) {
        if (c == 0) return "☀️";
        if (c == 1) return "🌤️";
        if (c == 2) return "⛅";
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
