# ONE native app preparation

This folder is the Capacitor project scaffold for packaging the existing ONE web app as native Android and iOS applications.

## Current state

- Capacitor 9.1.1 dependencies are pinned.
- App ID: `com.one.focus`.
- The web app is bundled from the sibling `one/` directory.
- Android and iOS platform projects have **not** been generated or built.
- No signed APK/AAB/IPA exists; nothing has been submitted to either store.

## Build prerequisites

- Node.js 24+ and npm.
- Android: Android Studio, Android SDK, JDK/Gradle versions required by the generated Capacitor 9 project.
- iOS: macOS with a supported Xcode version. iOS builds and signing cannot be completed on Windows.
- Store developer accounts, verified legal details, app privacy disclosures, screenshots and review compliance.

## Generate platform projects

From this directory:

```sh
npm install
npx cap add android
npx cap add ios
npm run cap:sync
npm run android
npm run ios
```

Generate platform projects only on supported development machines. After every web app change, run `npm run cap:sync`.

## Release safety

1. Complete real-device and external-user tests first.
2. Confirm privacy policy, support contact, data handling and account deletion behavior.
3. Test offline behavior, task persistence, notifications and accessibility in native builds.
4. Configure app icons, launch screens, bundle identifiers and signing.
5. Produce signed release artifacts and test them on physical devices.
6. Submit only after policy and store listing review.

Do not upload debug builds or claim store availability before approval.
