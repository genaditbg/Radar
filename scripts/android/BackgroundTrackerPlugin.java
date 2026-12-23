package bg.semeenradar.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "BackgroundTracker")
public class BackgroundTrackerPlugin extends Plugin {

    @PluginMethod
    public void configureAndStart(PluginCall call) {
        Context ctx = getContext();
        String uid = call.getString("uid", "");
        String familyId = call.getString("familyId", "");
        String refreshToken = call.getString("refreshToken", "");
        String apiKey = call.getString("apiKey", "");
        String projectId = call.getString("projectId", "");
        String databaseId = call.getString("databaseId", "");
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));

        SharedPreferences prefs = ctx.getSharedPreferences(
                LocationForegroundService.PREFS_NAME, Context.MODE_PRIVATE);
        SharedPreferences.Editor editor = prefs.edit();
        editor.putBoolean(LocationForegroundService.KEY_ENABLED, enabled);
        if (enabled) {
            editor.putString(LocationForegroundService.KEY_UID, uid);
            editor.putString(LocationForegroundService.KEY_FAMILY_ID, familyId);
            editor.putString(LocationForegroundService.KEY_REFRESH_TOKEN, refreshToken);
            editor.putString(LocationForegroundService.KEY_API_KEY, apiKey);
            editor.putString(LocationForegroundService.KEY_PROJECT_ID, projectId);
            editor.putString(LocationForegroundService.KEY_DATABASE_ID, databaseId);
        }
        editor.apply();

        boolean started = false;
        if (enabled && LocationForegroundService.hasCredentials(prefs)
                && LocationForegroundService.hasForegroundLocationPermission(ctx)) {
            try {
                Intent svcIntent = new Intent(ctx, LocationForegroundService.class);
                svcIntent.setAction(LocationForegroundService.ACTION_START);
                ContextCompat.startForegroundService(ctx, svcIntent);
                started = true;
            } catch (Exception ignored) {
                started = false;
            }
        } else {
            stopServiceInternal(ctx);
        }

        JSObject res = buildStatusObject(ctx);
        res.put("started", started);
        call.resolve(res);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(
                LocationForegroundService.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
                .putBoolean(LocationForegroundService.KEY_ENABLED, false)
                .remove(LocationForegroundService.KEY_REFRESH_TOKEN)
                .remove(LocationForegroundService.KEY_FAMILY_ID)
                .apply();
        stopServiceInternal(ctx);
        call.resolve(buildStatusObject(ctx));
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(buildStatusObject(getContext()));
    }

    @PluginMethod
    public void requestBackgroundLocation(PluginCall call) {
        Context ctx = getContext();
        if (!LocationForegroundService.hasForegroundLocationPermission(ctx)) {
            if (getActivity() != null) {
                ActivityCompat.requestPermissions(
                        getActivity(),
                        new String[]{
                                Manifest.permission.ACCESS_FINE_LOCATION,
                                Manifest.permission.ACCESS_COARSE_LOCATION
                        },
                        1001
                );
            }
            call.resolve(buildStatusObject(ctx));
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            boolean hasBg = ContextCompat.checkSelfPermission(
                    ctx, Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED;
            if (!hasBg && getActivity() != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    // Android 11+ requires granting "Allow all the time" from the system app settings or dialog
                    ActivityCompat.requestPermissions(
                            getActivity(),
                            new String[]{Manifest.permission.ACCESS_BACKGROUND_LOCATION},
                            1002
                    );
                } else {
                    ActivityCompat.requestPermissions(
                            getActivity(),
                            new String[]{Manifest.permission.ACCESS_BACKGROUND_LOCATION},
                            1002
                    );
                }
            }
        }
        call.resolve(buildStatusObject(ctx));
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= 33 && getActivity() != null) {
            boolean granted = ContextCompat.checkSelfPermission(
                    ctx, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
            if (!granted) {
                ActivityCompat.requestPermissions(
                        getActivity(),
                        new String[]{Manifest.permission.POST_NOTIFICATIONS},
                        1003
                );
            }
        }
        call.resolve(buildStatusObject(ctx));
    }

    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        Context ctx = getContext();
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.parse("package:" + ctx.getPackageName()));
            } else {
                intent = new Intent(Settings.ACTION_SETTINGS);
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
        } catch (Exception e) {
            try {
                Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(fallback);
            } catch (Exception ignored) {}
        }
        call.resolve();
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Context ctx = getContext();
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.parse("package:" + ctx.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
        } catch (Exception ignored) {}
        call.resolve();
    }

    private void stopServiceInternal(Context ctx) {
        try {
            Intent svcIntent = new Intent(ctx, LocationForegroundService.class);
            svcIntent.setAction(LocationForegroundService.ACTION_STOP);
            ctx.stopService(svcIntent);
        } catch (Exception ignored) {}
    }

    private JSObject buildStatusObject(Context ctx) {
        boolean hasFg = LocationForegroundService.hasForegroundLocationPermission(ctx);
        boolean hasBg = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                || ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_BACKGROUND_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
        boolean hasNotif = Build.VERSION.SDK_INT < 33
                || ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;

        boolean ignoringBattery = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            ignoringBattery = pm != null && pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
        }

        JSObject status = new JSObject();
        status.put("supported", true);
        status.put("running", LocationForegroundService.isRunning);
        status.put("hasLocationPermission", hasFg);
        status.put("hasBackgroundLocation", hasBg);
        status.put("hasNotificationPermission", hasNotif);
        status.put("ignoringBatteryOptimizations", ignoringBattery);
        return status;
    }
}
