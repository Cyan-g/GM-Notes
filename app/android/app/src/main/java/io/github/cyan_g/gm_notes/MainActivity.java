package io.github.cyan_g.gm_notes;

import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.os.Bundle;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SystemPlugin.class);
        registerPlugin(LanPlugin.class);
        super.onCreate(savedInstanceState);
        // The page scales its own text by the system font size (--fs-k), with its layout; the WebView must not do it too.
        getBridge().getWebView().getSettings().setTextZoom(100);
        fitScreen();
    }

    // A foldable that is folded or unfolded changes its size without restarting the activity (configChanges in the manifest).
    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        fitScreen();
    }

    /** Phones (smallest side under 600dp, Android's own phone/tablet line) stay in landscape, either way up, and give
     * the page the whole screen: the status and navigation bars come back with a swipe from the edge. Tablets and
     * unfolded foldables turn freely and keep their bars. */
    private void fitScreen() {
        boolean phone = getResources().getConfiguration().smallestScreenWidthDp < 600;
        setRequestedOrientation(phone ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (phone) {
            bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            bars.hide(WindowInsetsCompat.Type.systemBars());
        } else {
            bars.show(WindowInsetsCompat.Type.systemBars());
        }
    }
}
