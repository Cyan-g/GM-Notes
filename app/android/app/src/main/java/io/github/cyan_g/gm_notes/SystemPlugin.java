package io.github.cyan_g.gm_notes;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** What the web page can't see: the system's font size setting (the page scales its own text by it). */
@CapacitorPlugin(name = "System")
public class SystemPlugin extends Plugin {
    @PluginMethod
    public void fontScale(PluginCall call) {
        JSObject r = new JSObject();
        r.put("scale", (double) getContext().getResources().getConfiguration().fontScale);
        call.resolve(r);
    }
}
