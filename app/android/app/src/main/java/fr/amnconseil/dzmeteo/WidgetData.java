package fr.amnconseil.dzmeteo;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;

/** Accès aux données des widgets : ville propre à chaque widget, appel /api/widget, cache hors ligne par ville. */
final class WidgetData {
    static final String DEFAULT_API = "https://meteo.amn-conseil.fr";
    private WidgetData() {}

    static SharedPreferences app(Context ctx) { return ctx.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE); }
    static SharedPreferences own(Context ctx) { return ctx.getSharedPreferences("dz_widgets", Context.MODE_PRIVATE); }

    /** Ville choisie pour ce widget, sinon la ville affichée dans l'appli. */
    static JSONObject cityFor(Context ctx, int widgetId) {
        try {
            String own = widgetId == 0 ? null : own(ctx).getString("city_" + widgetId, null);
            String raw = own != null ? own : app(ctx).getString("widget_city", null);
            return raw == null ? null : new JSONObject(raw);
        } catch (Exception e) { return null; }
    }

    static void setCity(Context ctx, int widgetId, JSONObject city) {
        if (city == null) own(ctx).edit().remove("city_" + widgetId).apply();
        else own(ctx).edit().putString("city_" + widgetId, city.toString()).apply();
    }

    static String api(Context ctx) {
        try {
            String raw = app(ctx).getString("widget_city", null);
            String a = raw == null ? DEFAULT_API : new JSONObject(raw).optString("api", DEFAULT_API);
            return a.startsWith("http") ? a : DEFAULT_API;
        } catch (Exception e) { return DEFAULT_API; }
    }

    /** Données pour une ville ; en cas d'échec, dernière réponse connue marquée _offline. */
    static JSONObject fetch(Context ctx, JSONObject city) {
        if (city == null) return null;
        String key = "last_" + Math.round(city.optDouble("lat") * 100) + "_" + Math.round(city.optDouble("lon") * 100);
        try {
            String body = get(api(ctx) + "/api/widget?lat=" + city.getDouble("lat") + "&lon=" + city.getDouble("lon"));
            JSONObject w = new JSONObject(body);
            w.put("_city", city.optString("name", "DZ Météo"));
            w.put("_gps", city.optBoolean("gps", false));
            w.put("_fetched", System.currentTimeMillis());
            own(ctx).edit().putString(key, w.toString()).apply();
            return w;
        } catch (Exception e) {
            try {
                String last = own(ctx).getString(key, null);
                return last == null ? null : new JSONObject(last).put("_offline", true);
            } catch (Exception ignored) { return null; }
        }
    }

    static String get(String u) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
        c.setConnectTimeout(10000);
        c.setReadTimeout(15000);
        StringBuilder sb = new StringBuilder();
        try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"))) {
            String line;
            while ((line = r.readLine()) != null) sb.append(line);
        } finally { c.disconnect(); }
        return sb.toString();
    }

    /** Lien profond vers un lieu (ouvre l'appli sur cette ville). */
    static String placeLink(JSONObject city) {
        try {
            return DEFAULT_API + "/l?lat=" + city.getDouble("lat") + "&lon=" + city.getDouble("lon") + "&n=" + URLEncoder.encode(city.optString("name"), "UTF-8");
        } catch (Exception e) { return DEFAULT_API; }
    }

    /** Nuit selon le lever/coucher du jour (repli 19h–7h). */
    static boolean night(JSONObject w, String hhmm) {
        JSONObject s = w == null ? null : w.optJSONObject("sun");
        if (hhmm == null || hhmm.length() < 2) return false;
        String t = hhmm.length() >= 5 ? hhmm.substring(0, 5) : hhmm.substring(0, 2) + ":00";
        if (s != null && s.has("rise") && s.has("set")) return t.compareTo(s.optString("rise")) < 0 || t.compareTo(s.optString("set")) >= 0;
        try { int h = Integer.parseInt(t.substring(0, 2)); return h >= 19 || h < 7; } catch (Exception e) { return false; }
    }
}
