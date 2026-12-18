package fr.amnconseil.dzmeteo;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Permet à l'appli web de rafraîchir le widget quand la ville change. */
@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridgePlugin extends Plugin {
    @PluginMethod
    public void refresh(PluginCall call) {
        DzMeteoWidget.requestUpdate(getContext());
        call.resolve();
    }
}
