package fr.amnconseil.dzmeteo;

import android.Manifest;
import android.content.pm.PackageManager;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.os.Bundle;

import android.view.ViewGroup;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private StoreUpdate update;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetBridgePlugin.class);
        super.onCreate(savedInstanceState);
        AlertWorker.schedule(this);
        update = new StoreUpdate(this);
        fitKeyboard();
        darkBars();
        if (getBridge() != null) getBridge().getWebView().getSettings().setSupportZoom(false);
    }

    /** Barres du haut et du bas aux couleurs de l'appli, avec l'heure et les icônes en clair (fond blanc sinon en thème clair). */
    private void darkBars() {
        getWindow().setBackgroundDrawable(new ColorDrawable(0xFF0F1A33));
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        c.setAppearanceLightStatusBars(false);
        if (Build.VERSION.SDK_INT >= 35) c.setAppearanceLightNavigationBars(false);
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
    public void onResume() {
        super.onResume();
        if (update != null) update.check();
    }

    @Override
    public void onStop() {
        super.onStop();
        if (update != null) update.onStop();
    }

    @Override
    public void onDestroy() {
        if (update != null) update.onDestroy();
        super.onDestroy();
    }

    @Override
    public void onPause() {
        super.onPause();
        DzMeteoWidget.requestUpdate(this);
    }
}
