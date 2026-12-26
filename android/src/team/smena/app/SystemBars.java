
package team.smena.app;

import android.app.Activity;
import android.content.res.Configuration;
import android.os.Build;
import android.view.View;
import android.view.Window;
import android.view.WindowInsetsController;

final class SystemBars {
    private SystemBars() {}

    static void apply(Activity activity) {
        String appearance = activity.getSharedPreferences("navigation", Activity.MODE_PRIVATE).getString("appearance", "");
        Configuration config = new Configuration(activity.getResources().getConfiguration());
        if (appearance.endsWith("dark") || appearance.endsWith("light"))
            config.uiMode = (config.uiMode & ~Configuration.UI_MODE_NIGHT_MASK)
                | (appearance.endsWith("dark") ? Configuration.UI_MODE_NIGHT_YES : Configuration.UI_MODE_NIGHT_NO);
        boolean dark = (config.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        int color = activity.createConfigurationContext(config).getColor(R.color.background);
        Window window = activity.getWindow();
        View decor = window.getDecorView();
        decor.setBackgroundColor(color);
        if (Build.VERSION.SDK_INT < 35) {
            window.setStatusBarColor(color);
            window.setNavigationBarColor(color);
        }
        if (Build.VERSION.SDK_INT >= 30 && window.getInsetsController() != null) {
            int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            window.getInsetsController().setSystemBarsAppearance(dark ? 0 : mask, mask);
        } else {
            int mask = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            int flags = decor.getSystemUiVisibility();
            decor.setSystemUiVisibility(dark ? flags & ~mask : flags | mask);
        }
    }
}
