package fr.amnconseil.dzmeteo;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import androidx.work.Constraints;
import androidx.work.NetworkType;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.TimeUnit;

/** Rafraîchit le widget toutes les heures ; crée le canal « alertes » utilisé par les notifications FCM. */
public class AlertWorker extends Worker {

    static final String CHANNEL = "alertes";
    private static final String DEFAULT_API = "https://meteo.amn-conseil.fr";

    public AlertWorker(@NonNull Context ctx, @NonNull WorkerParameters p) { super(ctx, p); }

    public static void schedule(Context ctx) {
        createChannel(ctx);
        Constraints c = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(AlertWorker.class, 1, TimeUnit.HOURS)
                .setConstraints(c).build();
        WorkManager.getInstance(ctx).enqueueUniquePeriodicWork("dz-meteo-alertes", ExistingPeriodicWorkPolicy.KEEP, req);
    }

    static final String CHANNEL_ONGOING = "vigilance_en_cours";
    static final int ONGOING_ID = 4242;

    static void createChannel(Context ctx) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Alertes météo", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Neige, orages, fortes pluies, vent, canicule, gel à votre position");
            ctx.getSystemService(NotificationManager.class).createNotificationChannel(ch);
            NotificationChannel on = new NotificationChannel(CHANNEL_ONGOING, "Vigilance en cours (écran verrouillé)", NotificationManager.IMPORTANCE_LOW);
            on.setDescription("Rappel discret et permanent tant qu'une vigilance orange ou rouge est active");
            on.setShowBadge(false);
            on.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
            ctx.getSystemService(NotificationManager.class).createNotificationChannel(on);
        }
    }

    /** Déclenche tout de suite un rafraîchissement (widgets + vigilance en cours). */
    public static void runNow(Context ctx) {
        WorkManager.getInstance(ctx).enqueue(new androidx.work.OneTimeWorkRequest.Builder(AlertWorker.class)
                .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build());
    }

    /** Notification silencieuse et permanente pendant une vigilance orange/rouge sur la ville de l'appli. */
    static void updateOngoing(Context ctx) {
        NotificationManagerCompat nm = NotificationManagerCompat.from(ctx);
        String on = WidgetData.app(ctx).getString("notif_on", "1");
        String pref = WidgetData.app(ctx).getString("lock_alert", "1");
        JSONObject city = WidgetData.cityFor(ctx, 0);
        if ("0".equals(on) || "0".equals(pref) || city == null) { nm.cancel(ONGOING_ID); return; }
        JSONObject w = WidgetData.fetch(ctx, city);
        JSONArray alerts = w == null ? null : w.optJSONArray("alerts");
        JSONObject top = null;
        if (alerts != null) for (int i = 0; i < alerts.length(); i++) {
            JSONObject a = alerts.optJSONObject(i);
            String l = a.optString("level");
            if (("orange".equals(l) || "rouge".equals(l)) && (top == null || "rouge".equals(l))) top = a;
        }
        if (top == null) { nm.cancel(ONGOING_ID); return; }
        createChannel(ctx);
        Intent open = new Intent(ctx, MainActivity.class);
        open.setAction(Intent.ACTION_VIEW);
        open.setData(android.net.Uri.parse(WidgetData.placeLink(city)));
        PendingIntent pi = PendingIntent.getActivity(ctx, ONGOING_ID, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String start = top.optString("start", ""), end = top.optString("end", "");
        String when = (start.length() >= 13 ? start.substring(8, 10) + "/" + start.substring(5, 7) + " " + start.substring(11, 13) + "h" : "")
                + (end.length() >= 13 ? " → " + end.substring(8, 10) + "/" + end.substring(5, 7) + " " + end.substring(11, 13) + "h" : "");
        int n = alerts.length();
        String text = when + " · vigilance " + top.optString("level") + (n > 1 ? " · +" + (n - 1) + " autre(s)" : "");
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL_ONGOING)
                .setSmallIcon(R.drawable.ic_stat_meteo)
                .setColor("rouge".equals(top.optString("level")) ? 0xFFE53935 : 0xFFFB8C00)
                .setContentTitle(top.optString("title") + " · " + city.optString("name"))
                .setContentText(text)
                .setOngoing(true).setOnlyAlertOnce(true).setSilent(true)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setCategory(NotificationCompat.CATEGORY_STATUS)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setContentIntent(pi);
        try { nm.notify(ONGOING_ID, b.build()); } catch (SecurityException ignored) { }
    }

    @NonNull
    @Override
    public Result doWork() {
        // Les alertes sont désormais poussées par le serveur (FCM) ; ce travail périodique ne rafraîchit plus que le widget.
        Context ctx = getApplicationContext();
        DzMeteoWidget.requestUpdate(ctx);
        DzRainWidget.requestUpdate(ctx);
        try { updateOngoing(ctx); } catch (Exception ignored) { }
        return Result.success();
    }

    private static void notify(Context ctx, int id, String title, String text) {
        createChannel(ctx);
        Intent open = new Intent(ctx, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_meteo)
                .setColor(0xFF2AA39C)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(pi)
                .setAutoCancel(true);
        try {
            NotificationManagerCompat.from(ctx).notify(id, b.build());
        } catch (SecurityException ignored) { }
    }

    private static String get(String u) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
        c.setConnectTimeout(10000);
        c.setReadTimeout(20000);
        StringBuilder sb = new StringBuilder();
        try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"))) {
            String line;
            while ((line = r.readLine()) != null) sb.append(line);
        } finally {
            c.disconnect();
        }
        return sb.toString();
    }
}
