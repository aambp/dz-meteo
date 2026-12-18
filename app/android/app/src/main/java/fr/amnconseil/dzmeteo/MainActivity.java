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
    }

    @Override
    public void onPause() {
        super.onPause();
        DzMeteoWidget.requestUpdate(this);
    }
}
