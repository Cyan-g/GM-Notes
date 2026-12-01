package io.github.cyan_g.gm_notes;

import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        lockPhones();
    }

    // A foldable that is folded or unfolded changes its size without restarting the activity (configChanges in the manifest).
    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        lockPhones();
    }

    /** Phones (smallest side under 600dp, Android's own phone/tablet line) stay in landscape, either way up;
     * tablets and unfolded foldables turn freely. */
    private void lockPhones() {
        boolean phone = getResources().getConfiguration().smallestScreenWidthDp < 600;
        setRequestedOrientation(phone ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
    }
}
