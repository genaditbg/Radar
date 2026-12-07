import fs from 'fs';
import path from 'path';

// 1. Add Android permissions to AndroidManifest.xml
const manifestPath = 'android/app/src/main/AndroidManifest.xml';
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  const perms = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
    '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
    '<uses-feature android:name="android.hardware.location.gps" android:required="false" />',
  ];
  for (const p of perms) {
    if (!manifest.includes(p)) {
      manifest = manifest.replace('<application', `    ${p}\n    <application`);
    }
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

// 3. Configure WebView cookies/storage and runtime GPS permission in MainActivity.java
const mainActivityPath = 'android/app/src/main/java/bg/semeenradar/app/MainActivity.java';
if (fs.existsSync(mainActivityPath)) {
  const javaCode = `package bg.semeenradar.app;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            CookieManager cookieManager = CookieManager.getInstance();
            cookieManager.setAcceptCookie(true);
            cookieManager.setAcceptThirdPartyCookies(webView, true);

            WebSettings settings = webView.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setJavaScriptCanOpenWindowsAutomatically(true);
        }

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
                != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(
                this,
                new String[]{
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION
                },
                1001
            );
        }
    }
}
`;
  fs.writeFileSync(mainActivityPath, javaCode, 'utf8');
}
