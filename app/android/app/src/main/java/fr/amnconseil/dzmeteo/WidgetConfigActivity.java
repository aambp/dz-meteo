package fr.amnconseil.dzmeteo;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

/** Choix de la ville d'un widget (à la pose ou par appui long › Reconfigurer). */
public class WidgetConfigActivity extends Activity {

    private int widgetId = AppWidgetManager.INVALID_APPWIDGET_ID;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        Bundle ex = getIntent().getExtras();
        if (ex != null) widgetId = ex.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        Intent res = new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        setResult(RESULT_CANCELED, res);
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) { finish(); return; }

        LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setPadding(dp(16), dp(24), dp(16), dp(24));
        list.setBackgroundColor(0xFF15254A);
        TextView title = text("Ville du widget", 20, true);
        title.setPadding(dp(4), 0, 0, dp(12));
        list.addView(title);
        list.addView(item("⭐ Ville affichée dans l'appli", "Suit la ville choisie dans DZ Météo", null));
        try {
            String raw = WidgetData.app(this).getString("cities", "[]");
            JSONArray cities = new JSONArray(raw);
            for (int i = 0; i < cities.length(); i++) {
                JSONObject c = cities.getJSONObject(i);
                JSONObject city = new JSONObject().put("name", c.optString("name")).put("lat", c.optDouble("lat")).put("lon", c.optDouble("lon")).put("gps", c.optBoolean("gps"));
                list.addView(item((c.optBoolean("gps") ? "📍 " : "🏙️ ") + c.optString("name"), c.optBoolean("gps") ? "Ma position (mise à jour à l'ouverture de l'appli)" : c.optString("region", ""), city));
            }
        } catch (Exception ignored) { }
        TextView hint = text("Ajoutez d'autres villes dans l'appli avec ＋.", 13, false);
        hint.setTextColor(0xFF9DB0D6);
        hint.setPadding(dp(4), dp(12), 0, 0);
        list.addView(hint);
        ScrollView sv = new ScrollView(this);
        sv.setBackgroundColor(0xFF15254A);
        sv.addView(list);
        setContentView(sv);
    }

    private LinearLayout item(String name, String sub, JSONObject city) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.VERTICAL);
        row.setPadding(dp(14), dp(12), dp(14), dp(12));
        android.graphics.drawable.GradientDrawable bg = new android.graphics.drawable.GradientDrawable();
        bg.setColor(0xFF1A2B52); bg.setCornerRadius(dp(14));
        row.setBackground(bg);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.bottomMargin = dp(8);
        row.setLayoutParams(lp);
        row.addView(text(name, 16, true));
        if (sub != null && !sub.isEmpty()) { TextView s = text(sub, 12, false); s.setTextColor(0xFF9DB0D6); row.addView(s); }
        row.setOnClickListener(v -> choose(city));
        return row;
    }

    private void choose(JSONObject city) {
        WidgetData.setCity(this, widgetId, city);
        DzMeteoWidget.requestUpdate(this);
        DzRainWidget.requestUpdate(this);
        setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId));
        finish();
    }

    private TextView text(String s, int sp, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextColor(Color.WHITE);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setGravity(Gravity.START);
        if (bold) t.setTypeface(t.getTypeface(), android.graphics.Typeface.BOLD);
        return t;
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
}
