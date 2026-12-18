package fr.amnconseil.dzmeteo;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetBridgePlugin.class);
        super.onCreate(savedInstanceState);
        AlertWorker.schedule(this);
        // Alertes actives par défaut : on demande l'autorisation au 1er lancement (Android 13+)
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                && !getSharedPreferences("dzmeteo_alerts", MODE_PRIVATE).getBoolean("asked", false)) {
            getSharedPreferences("dzmeteo_alerts", MODE_PRIVATE).edit().putBoolean("asked", true).apply();
            ActivityCompat.requestPermissions(this, new String[]{ Manifest.permission.POST_NOTIFICATIONS }, 42);
        }
    }

    @Override
    public void onPause() {
        super.onPause();
        DzMeteoWidget.requestUpdate(this);
    }
}
