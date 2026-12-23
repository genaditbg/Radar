package bg.semeenradar.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;

import androidx.core.content.ContextCompat;

public class BootReceiver extends BroadcastReceiver {
    private static final String TAG = "SeemenRadarBoot";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        boolean shouldRestart =
                Intent.ACTION_BOOT_COMPLETED.equals(action)
                        || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                        || "android.intent.action.QUICKBOOT_POWERON".equals(action);

        if (!shouldRestart) return;

        SharedPreferences prefs = context.getSharedPreferences(
                LocationForegroundService.PREFS_NAME, Context.MODE_PRIVATE);
        if (!prefs.getBoolean(LocationForegroundService.KEY_ENABLED, false)) return;
        if (!LocationForegroundService.hasCredentials(prefs)) return;
        if (!LocationForegroundService.hasForegroundLocationPermission(context)) return;

        try {
            Intent svcIntent = new Intent(context, LocationForegroundService.class);
            svcIntent.setAction(LocationForegroundService.ACTION_START);
            ContextCompat.startForegroundService(context, svcIntent);
        } catch (Exception e) {
            Log.w(TAG, "Unable to start foreground service on boot: " + e.getMessage());
        }
    }
}
