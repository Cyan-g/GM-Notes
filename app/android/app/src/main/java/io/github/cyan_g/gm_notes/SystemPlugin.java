package io.github.cyan_g.gm_notes;

import android.view.View;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** What the web page can't see: the system's font size setting (the page scales its own text by it), and how far the
 * camera's cutout reaches into the page on each side (the page keeps its content clear of it). */
@CapacitorPlugin(name = "System")
public class SystemPlugin extends Plugin {
    @PluginMethod
    public void fontScale(PluginCall call) {
        JSObject r = new JSObject();
        r.put("scale", (double) getContext().getResources().getConfiguration().fontScale);
        call.resolve(r);
    }

    /** The cutout beyond the page's margins (MainActivity gives margins only for system bars that show), in CSS px. */
    @PluginMethod
    public void cutout(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            View root = getActivity().getWindow().getDecorView();
            WindowInsetsCompat w = ViewCompat.getRootWindowInsets(root);
            float d = getContext().getResources().getDisplayMetrics().density;
            JSObject r = new JSObject();
            Insets c = w == null ? Insets.NONE : w.getInsets(WindowInsetsCompat.Type.displayCutout());
            Insets b = w == null ? Insets.NONE : w.getInsets(WindowInsetsCompat.Type.systemBars());
            r.put("left", Math.max(0, c.left - b.left) / d);
            r.put("right", Math.max(0, c.right - b.right) / d);
            call.resolve(r);
        });
    }
}
