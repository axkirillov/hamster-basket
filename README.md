# hamster's basket
This app is my personal shopping list. It allows for multiple users editing the same data at the same time and will update all clients in real time.

## Android

The Android app lives in `android/` on the `android-build` branch. Build it with:

    npm ci
    npm run build
    npx cap sync android
    cd android && ./gradlew assembleRelease

Release builds are signed with the keystore in the `ANDROID_KEYSTORE_BASE64`,
`ANDROID_KEYSTORE_PASS` and `ANDROID_KEYSTORE_ALIAS` repository secrets. The
`android` workflow builds every push and publishes a GitHub release for tags
that match the version in `package.json` (for example `v1.0.0`). The release
asset must be named `hamster-basket.apk`.

The app checks the latest GitHub release at most once a day on launch, and the
footer on the list screen shows the installed version plus a manual
"Check for updates" button. Installing an update asks once for Android's
"install unknown apps" permission; lists are kept.
