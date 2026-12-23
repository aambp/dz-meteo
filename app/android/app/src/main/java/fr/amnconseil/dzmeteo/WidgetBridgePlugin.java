package fr.amnconseil.dzmeteo;

import android.Manifest;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** Pont appli web ↔ natif : rafraîchir le widget, activer les notifications d'alerte. */
@CapacitorPlugin(
        name = "WidgetBridge",
        permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) }
)
public class WidgetBridgePlugin extends Plugin {

    @PluginMethod
    public void refresh(PluginCall call) {
        DzMeteoWidget.requestUpdate(getContext());
        DzRainWidget.requestUpdate(getContext());
        AlertWorker.runNow(getContext());
        call.resolve();
    }

    /** Thème choisi dans l'appli : couleur des barres du téléphone, gardée pour le prochain lancement. */
    @PluginMethod
    public void theme(PluginCall call) {
        boolean light = Boolean.TRUE.equals(call.getBoolean("light", false));
        getContext().getSharedPreferences("dzm_look", android.content.Context.MODE_PRIVATE).edit().putBoolean("light", light).apply();
        getActivity().runOnUiThread(() -> { ((MainActivity) getActivity()).bars(light); call.resolve(); });
    }

    /** Fenêtre d'avis de Google Play, sans quitter l'appli (Google décide de l'afficher ou non). */
    @PluginMethod
    public void askReview(PluginCall call) {
        com.google.android.play.core.review.ReviewManager m = com.google.android.play.core.review.ReviewManagerFactory.create(getContext());
        m.requestReviewFlow().addOnCompleteListener(r -> {
            if (r.isSuccessful() && getActivity() != null) m.launchReviewFlow(getActivity(), r.getResult());
            call.resolve();
        });
    }

    /** Vrai si google-services.json était présent à la compilation (sinon FCM ferait planter l'appli). */
    @PluginMethod
    public void hasFirebase(PluginCall call) {
        int id = getContext().getResources().getIdentifier("google_app_id", "string", getContext().getPackageName());
        JSObject r = new JSObject();
        r.put("value", id != 0);
        call.resolve(r);
    }

    @PluginMethod
    public void notifications(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        if (!enabled) { resolve(call, false); return; }
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "onNotifPermission");
            return;
        }
        AlertWorker.schedule(getContext());
        resolve(call, true);
    }

    @PermissionCallback
    private void onNotifPermission(PluginCall call) {
        boolean ok = getPermissionState("notifications") == PermissionState.GRANTED;
        if (ok) AlertWorker.schedule(getContext());
        resolve(call, ok);
    }

    private void resolve(PluginCall call, boolean granted) {
        JSObject r = new JSObject();
        r.put("granted", granted);
        call.resolve(r);
    }
}
