# Little Phrasebook — packaging and offline release

The web build and Tauri app use the same Vite output. The browser build is a standalone static site; after the first successful online visit, the service worker keeps the shell and built assets available offline. Tauri bundles the same static output and does not need a network connection to start.

## Offline build and static hosting

1. Run `npm ci` and `npm run build`.
2. Run `node scripts/copy-offline-worker.mjs`.
3. Run `node scripts/write-precache-manifest.mjs`.
4. Host the contents of `dist/` at the origin root over HTTPS (localhost is allowed for development). Serve `sw.js` and `precache-manifest.json` without stale intermediary caching. The worker precaches every file in the manifest, swaps to a content-derived cache on upgrade, and removes old `little-phrasebook-shell-*` caches after activation.
5. Add `<link rel="manifest" href="/manifest.webmanifest">` in the document head and import `registerOfflineShell` from `src/offline/register.ts` once from the browser entry point. These two app-shell hookups must be applied by the app-entry owner when integrating slices.

To smoke test against a static host, run `BASE_URL=https://your-host.example npx playwright test e2e/offline.spec.mjs` in an environment with `@playwright/test` installed. First launch online, then verify the app still loads after network loss. For an upgrade test, publish a second build with changed assets and a new manifest revision, revisit online, then verify only the new prefixed cache remains and reload offline. The E2E suite checks the launched shell, offline reload, current cache key and manifest shape.

## Native project setup and builds

Use the locked local Tauri CLI. Android project initialization is idempotent; iOS host generation is available only on macOS with Xcode:

```sh
npm ci
./scripts/setup-mobile.sh
./scripts/setup-mobile.sh --ios
npm run tauri -- android build
npm run tauri -- ios build
npm run tauri -- build --target aarch64-apple-darwin
npm run tauri -- build --target x86_64-pc-windows-msvc
```

Run each target on its native toolchain. Android requires the configured Android SDK/NDK and Java; iOS requires Xcode and Apple signing setup; macOS requires Xcode command line tools; Windows requires the MSVC build tools and WebView2 runtime. CI should build Android APK and AAB, iOS IPA, macOS DMG, and Windows MSI/NSIS installer, install each artifact on a clean target, launch it, and complete one practice flow. Linux AppImage/deb is provisional and must be listed separately until the harness confirms it as a release target.

`src-tauri/icons/brand.svg` is the editable original icon source; PNG and ICO sizes are supplied alongside it. Keep the platform generated assets synchronized if the source icon changes. `src-tauri/Info.plist` contains purpose strings for microphone, local speech recognition and nearby-device discovery. `src-tauri/entitlements.plist` enables the macOS sandbox, user-selected files, outgoing network and audio input. Review these against actual feature use before signing and wire the entitlements path into the macOS bundle configuration in the integration build.

## Release record

For each target, record the exact artifact filename, SHA-256, signing state (signed/unsigned and identity), install/launch/practice result, public harness download URL, and here.now browser smoke result. Then run:

```sh
node scripts/release-check.mjs path/to/app.apk path/to/app.dmg path/to/setup.msi
```

The command prints filename, byte size and SHA-256 for each nonempty recognized artifact. It does not claim that a build is signed, installed, downloadable or smoke-tested; those fields must come from the release harness and target devices. Do not put signing keys, provisioning profiles or passwords in this repository.
