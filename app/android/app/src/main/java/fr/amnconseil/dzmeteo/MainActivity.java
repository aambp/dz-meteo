package fr.amnconseil.dzmeteo;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;

import android.view.ViewGroup;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetBridgePlugin.class);
        super.onCreate(savedInstanceState);
        AlertWorker.schedule(this);
        fitKeyboard();
    }

    /** Android 15+ (bord à bord) : Capacitor ignore le clavier dans ses marges, qui recouvrait alors la page. */
    private void fitKeyboard() {
        if (Build.VERSION.SDK_INT < 35 || getBridge() == null) return;
        ViewCompat.setOnApplyWindowInsetsListener(getBridge().getWebView(), (v, wi) -> {
            Insets bars = wi.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets ime = wi.getInsets(WindowInsetsCompat.Type.ime());
            ViewGroup.MarginLayoutParams lp = (ViewGroup.MarginLayoutParams) v.getLayoutParams();
            lp.setMargins(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
            v.setLayoutParams(lp);
            return WindowInsetsCompat.CONSUMED;
        });
    }

    @Override
    public void onPause() {
        super.onPause();
        DzMeteoWidget.requestUpdate(this);
    }
}
