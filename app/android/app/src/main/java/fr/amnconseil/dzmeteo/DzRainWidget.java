package fr.amnconseil.dzmeteo;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;

import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Widget « Pluie dans l'heure » : intensité au quart d'heure sur 3 h et phrase de synthèse. */
public class DzRainWidget extends AppWidgetProvider {

    private static final String BARS = "▁▂▃▄▅▆▇█";

    public static void requestUpdate(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, DzRainWidget.class));
        if (ids.length == 0) return;
        Intent i = new Intent(ctx, DzRainWidget.class);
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
                for (int id : ids) {
                    JSONObject city = WidgetData.cityFor(app, id);
                    mgr.updateAppWidget(id, build(app, WidgetData.fetch(app, city), city, id));
                }
            } finally { pending.finish(); }
        }).start();
    }

    @Override
    public void onDeleted(Context ctx, int[] ids) {
        for (int id : ids) WidgetData.setCity(ctx, id, null);
    }

    /** Phrase courte : « Pluie vers 18:00 », « Pluie jusqu'à 19:15 », null si rien en vue. */
    static String summary(JSONObject r) {
        if (r == null) return null;
        if (r.optBoolean("raining")) {
            String end = r.optString("end", "");
            return end.length() >= 16 ? "🌧️ Pluie jusqu'à " + end.substring(11, 16) : "🌧️ Pluie en cours";
        }
        String start = r.optString("start", "");
        return start.length() >= 16 ? "🌦️ Pluie vers " + start.substring(11, 16) : null;
    }

    private static RemoteViews build(Context ctx, JSONObject w, JSONObject city, int id) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.dz_rain_widget);
        Intent open = new Intent(ctx, MainActivity.class);
        if (city != null) { open.setAction(Intent.ACTION_VIEW); open.setData(android.net.Uri.parse(WidgetData.placeLink(city))); }
        v.setOnClickPendingIntent(R.id.r_root, PendingIntent.getActivity(ctx, 10000 + id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        if (w == null) { v.setTextViewText(R.id.r_text, "Ouvrez l'appli pour choisir une ville"); return v; }
        v.setTextViewText(R.id.r_city, (w.optBoolean("_gps") ? "📍 " : "") + w.optString("_city", "DZ Météo"));
        v.setTextViewText(R.id.r_time, new SimpleDateFormat("HH:mm", Locale.FRANCE).format(new Date(w.optLong("_fetched", System.currentTimeMillis())))
                + (w.optBoolean("_offline") ? " · hors ligne" : ""));
        JSONObject r = w.optJSONObject("rain");
        String s = summary(r);
        v.setTextViewText(R.id.r_text, s != null ? s : "☀️ Pas de pluie dans les 3 h");
        StringBuilder bars = new StringBuilder();
        JSONArray steps = r == null ? null : r.optJSONArray("steps");
        String t0 = "", t1 = "";
        if (steps != null) {
            for (int i = 0; i < steps.length() && i < 12; i++) {
                double mm = steps.optJSONObject(i).optDouble("mm", 0);
                // 0,1 mm/15 min = faible … 2 mm/15 min et plus = forte
                int lvl = mm < 0.05 ? -1 : (int) Math.min(7, Math.round(Math.log(mm / 0.05) / Math.log(40) * 7));
                bars.append(lvl < 0 ? '·' : BARS.charAt(Math.max(0, lvl)));
            }
            if (steps.length() > 0) t0 = steps.optJSONObject(0).optString("t");
            if (steps.length() > 11) t1 = steps.optJSONObject(11).optString("t");
        }
        v.setTextViewText(R.id.r_bars, bars.length() > 0 ? bars.toString() : "············");
        v.setTextViewText(R.id.r_from, t0);
        v.setTextViewText(R.id.r_to, t1);
        boolean wet = s != null;
        v.setInt(R.id.r_root, "setBackgroundResource", wet ? R.drawable.widget_bg_rain : WidgetData.night(w, new SimpleDateFormat("HH:mm", Locale.FRANCE).format(new Date())) ? R.drawable.widget_bg_night : R.drawable.widget_bg_clear);
        return v;
    }
}
