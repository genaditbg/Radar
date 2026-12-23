import fs from 'fs';
import path from 'path';

// 1. Add Android permissions, service, and boot receiver to AndroidManifest.xml
const manifestPath = 'android/app/src/main/AndroidManifest.xml';
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  const perms = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
    '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
    '<uses-permission android:name="android.permission.ACCESS_BACKGROUND_LOCATION" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_LOCATION" />',
    '<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />',
    '<uses-permission android:name="android.permission.WAKE_LOCK" />',
    '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    '<uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />',
    '<uses-feature android:name="android.hardware.location.gps" android:required="false" />',
  ];
  for (const p of perms) {
    if (!manifest.includes(p)) {
      manifest = manifest.replace('<application', `    ${p}\n    <application`);
    }
  }

  // Disable cloud backup of app-private SharedPreferences containing auth refresh token
  if (manifest.includes('android:allowBackup="true"')) {
    manifest = manifest.replace('android:allowBackup="true"', 'android:allowBackup="false"');
  } else if (!manifest.includes('android:allowBackup=')) {
    manifest = manifest.replace('<application', '<application\n        android:allowBackup="false"');
  }

  const serviceBlock = `
        <service
            android:name=".LocationForegroundService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="location" />

        <receiver
            android:name=".BootReceiver"
            android:enabled="true"
            android:exported="true"
            android:directBootAware="false">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
                <action android:name="android.intent.action.QUICKBOOT_POWERON" />
            </intent-filter>
        </receiver>
`;
  if (!manifest.includes('android:name=".LocationForegroundService"')) {
    manifest = manifest.replace('</application>', `${serviceBlock}    </application>`);
  }

  fs.writeFileSync(manifestPath, manifest, 'utf8');
}

// 2. Replace default launcher icons with app icons
const resDir = 'android/app/src/main/res';
const iconSrc192 = 'public/pwa-192x192.png';
const iconSrc512 = 'public/pwa-512x512.png';
if (fs.existsSync(resDir) && fs.existsSync(iconSrc192)) {
  for (const entry of fs.readdirSync(resDir)) {
    if (entry.startsWith('mipmap-')) {
      const dir = path.join(resDir, entry);
      const src =
        entry.includes('xxxhdpi') || entry.includes('xxhdpi') ? iconSrc512 : iconSrc192;
      for (const target of [
        'ic_launcher.png',
        'ic_launcher_round.png',
        'ic_launcher_foreground.png',
      ]) {
        const dest = path.join(dir, target);
        if (fs.existsSync(dest)) {
          fs.copyFileSync(src, dest);
        }
      }
    }
  }
}

// 3. Copy native Android Java sources for MainActivity, background service, boot receiver, and plugin bridge
const srcJavaDir = 'scripts/android';
const destJavaDir = 'android/app/src/main/java/bg/semeenradar/app';
if (fs.existsSync(srcJavaDir) && fs.existsSync(destJavaDir)) {
  for (const file of fs.readdirSync(srcJavaDir)) {
    if (file.endsWith('.java')) {
      fs.copyFileSync(path.join(srcJavaDir, file), path.join(destJavaDir, file));
    }
  }
}
