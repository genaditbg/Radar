package bg.semeenradar.app;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class LocationForegroundService extends Service {
    public static final String PREFS_NAME = "SeemenRadarTracker";
    public static final String KEY_ENABLED = "enabled";
    public static final String KEY_UID = "uid";
    public static final String KEY_FAMILY_ID = "familyId";
    public static final String KEY_REFRESH_TOKEN = "refreshToken";
    public static final String KEY_API_KEY = "apiKey";
    public static final String KEY_PROJECT_ID = "projectId";
    public static final String KEY_DATABASE_ID = "databaseId";

    public static final String ACTION_START = "bg.semeenradar.app.START_TRACKING";
    public static final String ACTION_STOP = "bg.semeenradar.app.STOP_TRACKING";

    private static final String TAG = "SeemenRadarSvc";
    private static final String CHANNEL_ID = "semeen_radar_location";
    private static final int NOTIFICATION_ID = 7001;

    private static final long MIN_SYNC_MOVING_MS = 20_000L;
    private static final long MIN_SYNC_HEARTBEAT_MS = 120_000L;
    private static final float MIN_MOVE_METERS = 20f;
    private static final long HEARTBEAT_POLL_MS = 60_000L;
    private static final long AUTH_BACKOFF_MS = 5 * 60_000L;

    public static volatile boolean isRunning = false;

    private LocationManager locationManager;
    private ExecutorService executor;
    private Handler mainHandler;
    private Location lastUploadedLocation;
    private Location latestKnownLocation;
    private long lastUploadMs = 0L;
    private long backoffUntilMs = 0L;

    private String cachedIdToken = null;
    private long idTokenExpiresAtMs = 0L;

    private final LocationListener locationListener = new LocationListener() {
        @Override
        public void onLocationChanged(Location location) {
            if (location == null) return;
            latestKnownLocation = pickBetterLocation(latestKnownLocation, location);
            maybeUploadLocation(latestKnownLocation, false);
        }

        @Override
        public void onStatusChanged(String provider, int status, Bundle extras) {}

        @Override
        public void onProviderEnabled(String provider) {}

        @Override
        public void onProviderDisabled(String provider) {}
    };

    private final Runnable heartbeatRunnable = new Runnable() {
        @Override
        public void run() {
            if (!isRunning) return;
            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            if (!prefs.getBoolean(KEY_ENABLED, false)) {
                stopSelfGracefully();
                return;
            }
            Location best = getBestLastKnownLocation();
            if (best != null) {
                latestKnownLocation = pickBetterLocation(latestKnownLocation, best);
                maybeUploadLocation(latestKnownLocation, true);
            }
            mainHandler.postDelayed(this, HEARTBEAT_POLL_MS);
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        executor = Executors.newSingleThreadExecutor();
        mainHandler = new Handler(Looper.getMainLooper());
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        createNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopSelfGracefully();
            return START_NOT_STICKY;
        }

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        if (!prefs.getBoolean(KEY_ENABLED, false) || !hasCredentials(prefs)) {
            stopSelfGracefully();
            return START_NOT_STICKY;
        }

        if (!hasForegroundLocationPermission(this)) {
            Log.w(TAG, "Missing location permission, stopping service.");
            stopSelfGracefully();
            return START_NOT_STICKY;
        }

        try {
            Notification notification = buildNotification();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
        } catch (Exception e) {
            Log.e(TAG, "Unable to enter foreground: " + e.getMessage());
            stopSelfGracefully();
            return START_NOT_STICKY;
        }

        backoffUntilMs = 0L;
        if (!isRunning) {
            isRunning = true;
            startLocationUpdates();
            mainHandler.removeCallbacks(heartbeatRunnable);
            mainHandler.postDelayed(heartbeatRunnable, 5_000L);
        }

        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        if (prefs.getBoolean(KEY_ENABLED, false) && hasCredentials(prefs)) {
            try {
                Intent restartIntent = new Intent(getApplicationContext(), LocationForegroundService.class);
                restartIntent.setAction(ACTION_START);
                int pendingFlags = PendingIntent.FLAG_ONE_SHOT | PendingIntent.FLAG_IMMUTABLE;
                PendingIntent pi = PendingIntent.getService(
                        getApplicationContext(), 7002, restartIntent, pendingFlags);
                AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
                if (am != null) {
                    long triggerAt = SystemClock.elapsedRealtime() + 5_000L;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pi);
                    } else {
                        am.set(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pi);
                    }
                }
            } catch (Exception e) {
                Log.w(TAG, "Unable to schedule restart on task removed: " + e.getMessage());
            }
        }
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        isRunning = false;
        if (mainHandler != null) {
            mainHandler.removeCallbacks(heartbeatRunnable);
        }
        stopLocationUpdates();
        if (executor != null) {
            executor.shutdownNow();
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void stopSelfGracefully() {
        isRunning = false;
        stopLocationUpdates();
        try {
            stopForeground(true);
        } catch (Exception ignored) {}
        stopSelf();
    }

    private void startLocationUpdates() {
        if (locationManager == null || !hasForegroundLocationPermission(this)) return;
        try {
            if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                locationManager.requestLocationUpdates(
                        LocationManager.GPS_PROVIDER,
                        30_000L,
                        10f,
                        locationListener,
                        Looper.getMainLooper()
                );
            }
        } catch (Exception e) {
            Log.w(TAG, "GPS provider unavailable: " + e.getMessage());
        }
        try {
            if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locationManager.requestLocationUpdates(
                        LocationManager.NETWORK_PROVIDER,
                        30_000L,
                        15f,
                        locationListener,
                        Looper.getMainLooper()
                );
            }
        } catch (Exception e) {
            Log.w(TAG, "Network provider unavailable: " + e.getMessage());
        }
    }

    private void stopLocationUpdates() {
        if (locationManager == null) return;
        try {
            locationManager.removeUpdates(locationListener);
        } catch (Exception ignored) {}
    }

    private Location getBestLastKnownLocation() {
        if (locationManager == null || !hasForegroundLocationPermission(this)) return null;
        Location gps = null;
        Location net = null;
        try {
            gps = locationManager.getLastKnownLocation(LocationManager.GPS_PROVIDER);
        } catch (Exception ignored) {}
        try {
            net = locationManager.getLastKnownLocation(LocationManager.NETWORK_PROVIDER);
        } catch (Exception ignored) {}
        return pickBetterLocation(gps, net);
    }

    private Location pickBetterLocation(Location a, Location b) {
        if (a == null) return b;
        if (b == null) return a;
        long timeDelta = b.getTime() - a.getTime();
        if (timeDelta > 60_000L) return b;
        if (timeDelta < -60_000L) return a;
        if (b.hasAccuracy() && a.hasAccuracy()) {
            return b.getAccuracy() <= a.getAccuracy() ? b : a;
        }
        return b.getTime() >= a.getTime() ? b : a;
    }

    private void maybeUploadLocation(Location location, boolean isHeartbeat) {
        if (location == null || executor == null || executor.isShutdown()) return;
        long now = System.currentTimeMillis();
        if (now < backoffUntilMs) return;

        long elapsed = now - lastUploadMs;
        boolean movedEnough = lastUploadedLocation == null
                || location.distanceTo(lastUploadedLocation) >= MIN_MOVE_METERS;

        if (lastUploadMs > 0L) {
            if (movedEnough && elapsed < MIN_SYNC_MOVING_MS) return;
            if (!movedEnough && elapsed < MIN_SYNC_HEARTBEAT_MS) return;
            if (!isHeartbeat && !movedEnough && elapsed < MIN_SYNC_HEARTBEAT_MS) return;
        }

        final Location snapshot = new Location(location);
        lastUploadMs = now;
        lastUploadedLocation = snapshot;

        executor.execute(() -> uploadLocationToFirestore(snapshot));
    }

    private void uploadLocationToFirestore(Location location) {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        if (!prefs.getBoolean(KEY_ENABLED, false)) return;

        String uid = prefs.getString(KEY_UID, "");
        String familyId = prefs.getString(KEY_FAMILY_ID, "");
        String refreshToken = prefs.getString(KEY_REFRESH_TOKEN, "");
        String apiKey = prefs.getString(KEY_API_KEY, "");
        String projectId = prefs.getString(KEY_PROJECT_ID, "");
        String databaseId = prefs.getString(KEY_DATABASE_ID, "");

        if (uid.isEmpty() || familyId.isEmpty() || refreshToken.isEmpty()
                || apiKey.isEmpty() || projectId.isEmpty() || databaseId.isEmpty()) {
            return;
        }

        String idToken = getValidIdToken(apiKey, refreshToken, false);
        if (idToken == null) return;

        int status = sendFirestoreCommit(projectId, databaseId, familyId, uid, idToken, location);
        if (status == 401) {
            String refreshed = getValidIdToken(apiKey, refreshToken, true);
            if (refreshed != null) {
                status = sendFirestoreCommit(projectId, databaseId, familyId, uid, refreshed, location);
            }
        }

        if (status == 400 || status == 403 || status == 404) {
            Log.w(TAG, "Firestore commit returned HTTP " + status + ", backing off.");
            backoffUntilMs = System.currentTimeMillis() + AUTH_BACKOFF_MS;
        }
    }

    private String getValidIdToken(String apiKey, String refreshToken, boolean forceRefresh) {
        long now = System.currentTimeMillis();
        if (!forceRefresh && cachedIdToken != null && now < (idTokenExpiresAtMs - 300_000L)) {
            return cachedIdToken;
        }

        HttpURLConnection conn = null;
        try {
            URL url = new URL("https://securetoken.googleapis.com/v1/token?key=" + URLEncoder.encode(apiKey, "UTF-8"));
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(15_000);
            conn.setReadTimeout(15_000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");

            String body = "grant_type=refresh_token&refresh_token=" + URLEncoder.encode(refreshToken, "UTF-8");
            try (OutputStream os = conn.getOutputStream()) {
                os.write(body.getBytes(StandardCharsets.UTF_8));
            }

            int code = conn.getResponseCode();
            if (code != 200) {
                Log.w(TAG, "Token refresh failed HTTP " + code);
                if (code == 400 || code == 403) {
                    backoffUntilMs = System.currentTimeMillis() + AUTH_BACKOFF_MS;
                }
                return null;
            }

            String response = readStream(conn.getInputStream());
            JSONObject json = new JSONObject(response);
            String newIdToken = json.optString("id_token", "");
            String newRefreshToken = json.optString("refresh_token", "");
            long expiresInSec = json.optLong("expires_in", 3600L);

            if (!newIdToken.isEmpty()) {
                cachedIdToken = newIdToken;
                idTokenExpiresAtMs = System.currentTimeMillis() + (expiresInSec * 1000L);
            }
            if (!newRefreshToken.isEmpty() && !newRefreshToken.equals(refreshToken)) {
                getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                        .edit()
                        .putString(KEY_REFRESH_TOKEN, newRefreshToken)
                        .apply();
            }
            return cachedIdToken;
        } catch (Exception e) {
            Log.w(TAG, "Token refresh error: " + e.getMessage());
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private int sendFirestoreCommit(
            String projectId,
            String databaseId,
            String familyId,
            String uid,
            String idToken,
            Location location
    ) {
        HttpURLConnection conn = null;
        try {
            double lat = Math.min(90.0, Math.max(-90.0, Math.round(location.getLatitude() * 1_000_000.0) / 1_000_000.0));
            double lng = Math.min(180.0, Math.max(-180.0, Math.round(location.getLongitude() * 1_000_000.0) / 1_000_000.0));
            double accuracy = location.hasAccuracy()
                    ? Math.min(100000.0, Math.max(0.0, Math.round(location.getAccuracy())))
                    : 50.0;
            double speedKmh = location.hasSpeed()
                    ? Math.min(500.0, Math.max(0.0, Math.round(location.getSpeed() * 36.0) / 10.0))
                    : 0.0;

            int[] batteryInfo = readBatteryState();
            int batteryLevel = batteryInfo[0];
            boolean isCharging = batteryInfo[1] == 1;

            String docPath = "projects/" + projectId
                    + "/databases/" + databaseId
                    + "/documents/families/" + familyId
                    + "/members/" + uid;

            JSONObject fields = new JSONObject();
            fields.put("lat", new JSONObject().put("doubleValue", lat));
            fields.put("lng", new JSONObject().put("doubleValue", lng));
            fields.put("accuracy", new JSONObject().put("doubleValue", accuracy));
            fields.put("speed", new JSONObject().put("doubleValue", speedKmh));
            fields.put("batteryLevel", new JSONObject().put("integerValue", String.valueOf(batteryLevel)));
            fields.put("isCharging", new JSONObject().put("booleanValue", isCharging));

            JSONArray maskPaths = new JSONArray();
            maskPaths.put("lat");
            maskPaths.put("lng");
            maskPaths.put("accuracy");
            maskPaths.put("speed");
            maskPaths.put("batteryLevel");
            maskPaths.put("isCharging");

            JSONArray transforms = new JSONArray();
            transforms.put(new JSONObject()
                    .put("fieldPath", "lastSeenAt")
                    .put("setToServerValue", "REQUEST_TIME"));
            transforms.put(new JSONObject()
                    .put("fieldPath", "updatedAt")
                    .put("setToServerValue", "REQUEST_TIME"));

            JSONObject write = new JSONObject();
            write.put("update", new JSONObject()
                    .put("name", docPath)
                    .put("fields", fields));
            write.put("updateMask", new JSONObject().put("fieldPaths", maskPaths));
            write.put("updateTransforms", transforms);
            write.put("currentDocument", new JSONObject().put("exists", true));

            JSONObject payload = new JSONObject();
            payload.put("writes", new JSONArray().put(write));

            String endpoint = "https://firestore.googleapis.com/v1/projects/"
                    + projectId + "/databases/" + databaseId + "/documents:commit";
            URL url = new URL(endpoint);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(15_000);
            conn.setReadTimeout(15_000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Authorization", "Bearer " + idToken);
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");

            byte[] bytes = payload.toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(bytes);
            }

            int code = conn.getResponseCode();
            if (code >= 400) {
                InputStream err = conn.getErrorStream();
                if (err != null) {
                    Log.w(TAG, "Firestore error (" + code + "): " + readStream(err));
                }
            }
            return code;
        } catch (Exception e) {
            Log.w(TAG, "Firestore upload error: " + e.getMessage());
            return 0;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private int[] readBatteryState() {
        try {
            IntentFilter filter = new IntentFilter(Intent.ACTION_BATTERY_CHANGED);
            Intent statusIntent = registerReceiver(null, filter);
            if (statusIntent == null) return new int[]{-1, 0};
            int level = statusIntent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
            int scale = statusIntent.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
            int pct = -1;
            if (level >= 0 && scale > 0) {
                pct = Math.min(100, Math.max(0, Math.round((level * 100f) / scale)));
            }
            int status = statusIntent.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
            boolean charging = status == BatteryManager.BATTERY_STATUS_CHARGING
                    || status == BatteryManager.BATTERY_STATUS_FULL;
            return new int[]{pct, charging ? 1 : 0};
        } catch (Exception e) {
            return new int[]{-1, 0};
        }
    }

    private String readStream(InputStream stream) throws Exception {
        StringBuilder sb = new StringBuilder();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            String line;
            while ((line = br.readLine()) != null) {
                sb.append(line);
            }
        }
        return sb.toString();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Споделяне на локация",
                    NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Поддържа Семеен Радар активен на заден фон.");
            channel.setShowBadge(false);
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private Notification buildNotification() {
        Intent launchIntent = new Intent(this, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pendingIntent = PendingIntent.getActivity(this, 0, launchIntent, flags);

        return new NotificationCompat.Builder(this, CHANNEL_ID)
                .setContentTitle("Семеен Радар е активен")
                .setContentText("Споделяте позицията си със семейството на заден фон.")
                .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                .setOngoing(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setCategory(NotificationCompat.CATEGORY_SERVICE)
                .setContentIntent(pendingIntent)
                .build();
    }

    public static boolean hasCredentials(SharedPreferences prefs) {
        return !prefs.getString(KEY_UID, "").isEmpty()
                && !prefs.getString(KEY_FAMILY_ID, "").isEmpty()
                && !prefs.getString(KEY_REFRESH_TOKEN, "").isEmpty()
                && !prefs.getString(KEY_API_KEY, "").isEmpty()
                && !prefs.getString(KEY_PROJECT_ID, "").isEmpty()
                && !prefs.getString(KEY_DATABASE_ID, "").isEmpty();
    }

    public static boolean hasForegroundLocationPermission(Context ctx) {
        return ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED
                || ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
    }
}
