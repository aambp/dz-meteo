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

    static void createChannel(Context ctx) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Alertes météo", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Neige, orages, fortes pluies, vent, canicule, gel à votre position");
            ctx.getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
    }

    @NonNull
    @Override
    public Result doWork() {
        // Les alertes sont désormais poussées par le serveur (FCM) ; ce travail périodique ne rafraîchit plus que le widget.
        DzMeteoWidget.requestUpdate(getApplicationContext());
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
