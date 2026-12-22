package fr.amnconseil.dzmeteo;

import android.content.SharedPreferences;
import android.widget.Toast;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;

import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.InstallStateUpdatedListener;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.InstallStatus;
import com.google.android.play.core.install.model.UpdateAvailability;

/**
 * Mise à jour proposée dans l'appli par Google Play : téléchargement en arrière-plan,
 * puis installation quand l'utilisateur quitte l'appli. Sans effet si l'appli ne vient pas du Play Store.
 */
class StoreUpdate {
    private static final long ASK_AGAIN = 2 * 24 * 3600_000L; // après un refus, on ne redemande pas avant 2 jours
    private final AppCompatActivity act;
    private final AppUpdateManager manager;
    private final ActivityResultLauncher<IntentSenderRequest> launcher;
    private boolean ready = false, told = false;
    private final InstallStateUpdatedListener listener = (s) -> { if (s.installStatus() == InstallStatus.DOWNLOADED) onReady(); };

    /** À créer dans onCreate (l'enregistrement du résultat doit précéder le démarrage de l'écran). */
    StoreUpdate(AppCompatActivity a) {
        act = a;
        manager = AppUpdateManagerFactory.create(a.getApplicationContext());
        launcher = a.registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), (r) -> { });
        manager.registerListener(listener);
    }

    void check() {
        manager.getAppUpdateInfo().addOnSuccessListener((info) -> {
            if (info.installStatus() == InstallStatus.DOWNLOADED) { onReady(); return; }
            if (info.updateAvailability() != UpdateAvailability.UPDATE_AVAILABLE || !info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE)) return;
            SharedPreferences p = WidgetData.own(act);
            int code = info.availableVersionCode();
            long now = System.currentTimeMillis();
            if (p.getInt("upd_code", 0) == code && now - p.getLong("upd_at", 0) < ASK_AGAIN) return;
            p.edit().putInt("upd_code", code).putLong("upd_at", now).apply();
            try { manager.startUpdateFlowForResult(info, launcher, AppUpdateOptions.newBuilder(AppUpdateType.FLEXIBLE).build()); }
            catch (Exception ignored) { } // écran fermé entre-temps : nouvelle tentative plus tard
        });
    }

    private void onReady() {
        ready = true;
        if (told || act.isFinishing()) return;
        told = true;
        Toast.makeText(act, R.string.update_ready, Toast.LENGTH_LONG).show();
    }

    /** Appli quittée : la mise à jour téléchargée s'installe sans rien interrompre. */
    void onStop() { if (ready) manager.completeUpdate(); }

    void onDestroy() { manager.unregisterListener(listener); }
}
