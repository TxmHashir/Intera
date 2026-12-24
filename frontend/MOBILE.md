# Intera — Mobile apps (iPhone & Android)

The Intera web app (this `frontend/`) is packaged as **native iOS and Android
apps using [Capacitor](https://capacitorjs.com/)**. The native app is the exact
web app running inside a native WebView, so every feature — 3D product viewing,
AR try-on, body scan, education AR — is identical to the website. No separate
mobile codebase to maintain.

```
frontend/
├── src/ ...............  the React app (one source of truth)
├── dist/ ..............  `npm run build` output — what gets packaged
├── capacitor.config.json
├── android/ ...........  native Android project (Gradle)   → APK / AAB
└── ios/ ...............  native iOS project (Xcode)         → IPA  (build on a Mac)
```

App identity: **name** `Intera`, **bundle/app id** `com.intera.app`.

---

## 1. One-time setup (already done)

- Capacitor core/cli/android/ios installed.
- `android/` and `ios/` native projects generated.
- **Camera permission** wired for AR:
  - Android: `CAMERA` in `android/app/src/main/AndroidManifest.xml`.
  - iOS: `NSCameraUsageDescription` + `NSMotionUsageDescription` in `ios/App/App/Info.plist`.
- **Auth works natively without cookies.** The backend now also returns the JWT
  in the login/register response body; the frontend stores it and sends it as
  `Authorization: Bearer <token>`. (Browsers keep using the httpOnly cookie.)
  This avoids WebView cross-site-cookie blocking, which otherwise breaks login
  in a packaged app.

## 2. Point the app at your backend — important

A packaged app has **no dev proxy**, so set the backend origin in
**`frontend/.env.production`** before building:

```
VITE_API_URL=https://your-deployed-backend.example.com
```

- Must be **HTTPS with a valid certificate** for a store/device build.
- Leave it **blank** to build an *offline/demo* app: marketing pages, the 3D
  viewer and camera AR try-on still work from bundled assets, but anything that
  calls the server (login, live catalogs, enquiries, billing) will fail.
- For quick LAN testing you can use `http://<your-pc-ip>:4000`, but Android
  blocks cleartext HTTP by default — prefer a tunnel (ngrok/cloudflared) giving
  an HTTPS URL, or deploy the backend.

After changing it, **rebuild**: `npm run build:mobile`.

## 3. The core workflow

Whenever you change the web app, rebuild and re-sync into the native shells:

```bash
npm run build:mobile      # = vite build && cap sync
```

Helper scripts (in `package.json`):

| Script | Does |
|---|---|
| `npm run build:mobile` | Build web + copy into android/ and ios/ |
| `npm run sync`         | Copy latest build into native projects |
| `npm run open:android` | Open the project in Android Studio |
| `npm run open:ios`     | Open the project in Xcode (macOS only) |
| `npm run run:android`  | Build & run on a connected Android device/emulator |

---

## 4. Build Android (Windows — local)   ✅ already built once

A ready-to-install debug APK is at the repo root:
**`Intera-android-debug.apk`** (built with `VITE_API_URL` blank = demo mode).

Requirements to rebuild:
- Android SDK at `%LOCALAPPDATA%\Android\Sdk` with **platform 36** installed.
- **JDK 21 or newer** (Capacitor 9 compiles the `capacitor-android` module at
  Java 21; JDK 17 fails with `invalid source release: 21`). JDK **25** works.

```powershell
cd "D:\intera web project\Intera\frontend"
npm run build:mobile
cd android
$env:JAVA_HOME = "C:\Program Files\Java\jdk-25"
.\gradlew assembleDebug
```

Output APK: `android/app/build/outputs/apk/debug/app-debug.apk` — copy to an
Android phone and install (enable "install from unknown sources"), or:

```powershell
adb install -r app\build\outputs\apk\debug\app-debug.apk
```

### Why `compileSdk = 36` and `androidx.core = 1.17.0` (in `android/variables.gradle`)
Capacitor 9.2 ships pointing at **API 37** and `androidx.core:1.19.1`, which
require compiling against API 37. API 37 is too new to install through the
current SDK command-line tools, so the project is pinned to the stable, widely
available **API 36 (Android 16)** plus the newest `androidx.core` that compiles
against it (`1.17.0`). This builds cleanly locally and on Codemagic. If you
later install the API 37 platform, you can restore `37` / `1.19.1`.

Release AAB for the Play Store needs a signing keystore:
`.\gradlew bundleRelease` after configuring `signingConfigs` in
`android/app/build.gradle`.

## 5. Build iPhone (iOS)

iOS **cannot be built on Windows** — it needs macOS + Xcode. Two options:

### Option A — Codemagic (cloud Mac, no Mac needed)
`codemagic.yaml` is in the repo root with an `ios-workflow`. In Codemagic:
1. Connect this repository.
2. Add an **App Store Connect** integration (needs an Apple Developer account,
   $99/yr) and iOS code signing (`com.intera.app`).
3. Create an environment group **`intera`** with `VITE_API_URL`.
4. Run `ios-workflow` → downloads an installable `.ipa`.
   (The `android-workflow` builds the APK in the cloud too — no local JDK/SDK needed.)

### Option B — on a Mac
```bash
npm run build:mobile
npm run open:ios          # opens ios/App/App.xcodeproj in Xcode (Capacitor 9 uses SPM, no CocoaPods)
```
Then set your signing team in Xcode and Run on a device/simulator.

---

## 6. AR / camera notes

- Face/body try-on and body scan use the live camera via `getUserMedia`. This
  works in the WebView because Capacitor serves the app from a **secure origin**
  (`https://localhost` on Android, `capacitor://localhost` on iOS). The OS will
  prompt for camera permission the first time.
- The **education AR** (heart/skeleton) additionally tries WebXR
  `immersive-ar` (walk-around world placement). WebXR is not available in a
  plain WebView, but the code already detects this (`isSessionSupported`) and
  **falls back** to the on-screen camera mode automatically.
