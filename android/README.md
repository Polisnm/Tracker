# Build MoneyMate Android APK

This container cannot compile signed `.apk` binaries directly because Java and the Android SDK are not installed here. Use either option below to produce a real installable APK:

## Option 1: Build automatically with GitHub Actions (Recommended, ~2 min)
1. Push this repo to GitHub.
2. Open the **Actions** tab → select **Build MoneyMate APK** → click **Run workflow**.
3. When it finishes, download the **`moneymate-debug-apk`** artifact (`app-debug.apk`) and install it on your Android phone.

## Option 2: Build locally in Android Studio
1. Open the `android/` folder in **Android Studio**.
2. Wait for Gradle Sync to complete.
3. Click **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
4. Grab the APK from `android/app/build/outputs/apk/debug/app-debug.apk`.
