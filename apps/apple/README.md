# Uchiva for iPhone and Apple Watch

Open `Uchiva.xcodeproj` and select the **Uchiva** scheme for iPhone or **UchivaWatch** for Apple Watch. The deployment targets are iOS 18 and watchOS 11. The Xcode project uses the local UchivaCore Swift package.

From the repository root:

```sh
xcodebuild -project apps/apple/Uchiva.xcodeproj -scheme Uchiva \
  -destination 'generic/platform=iOS Simulator' build
xcodebuild -project apps/apple/Uchiva.xcodeproj -scheme UchivaWatch \
  -destination 'generic/platform=watchOS Simulator' build
swift test --package-path apps/apple
npm run check:tokens
```

Pair the simulators in Xcode's Devices and Simulators window. The iPhone target embeds the watch app. For hardware, select the same Apple development team for both targets and install on an iPhone paired to the Apple Watch.

Run iPhone XCTest on one of the devices returned by `xcrun simctl list devices available`:

```sh
xcodebuild -project apps/apple/Uchiva.xcodeproj -scheme Uchiva \
  -destination 'platform=iOS Simulator,id=<device-id>' test
```

For simulator pairing checks, run the signed development build from Xcode on the paired simulators. Use the same `UCHIVA_BUNDLE_ID` for both targets and verify that the watch is installed for the active pair.

## Staging sign-in

The default API origin is `https://uchiva.vhonta.dev`. Override the `UCHIVA_API_ORIGIN` build setting for a staging gateway that supports Uchiva application sessions. Use the exact HTTPS origin without a trailing slash. Add the exact redirect URI `dev.vhonta.uchiva.ios:/oauth/callback` to **Allowed redirect URIs** on the Cloudflare Access application protecting `/api/session/access`. If you override the app's bundle ID, register that ID as the callback scheme instead.

Follow the [staging environment instructions](../../README.md#stage-uchiva-application-sessions) for isolation. Verify that an approved returning player sees their existing profile, a new player reaches registration, and denying or canceling sign-in leaves the iPhone signed out. Sign out from the iPhone and verify that the player's separate web session still works.

## Paired match verification

Use fictional players on the staging origin. Start a game on iPhone, open it from the watch offer, then invite the second player and open the exact invitation on their phone. Confirm that the Apple apps and another signed-in client show the same score, next server, correction, and rematch.

Repeat with the iPhone locked and the debugger detached. Tap for the wearer, swipe left for the opponent, and hold and release to undo the last rally. Lower and raise the watch between points and confirm inactive touches do not score. Disconnect the phone, record points on the watch, and reconnect. Verify that each queued point saves once and that signing out or switching accounts prevents previous queued actions from syncing into the new session.

## Internal TestFlight preparation

1. Select the same Apple Developer team for the **Uchiva** and **UchivaWatch** targets. Use the iPhone bundle ID for the App Store Connect record and keep the watch bundle ID under that prefix. Install a development-signed build on the paired devices before archiving.
2. Set `UCHIVA_API_ORIGIN` for the intended tester environment and verify its callback allowlist with a staging account. Keep signing identities and test accounts out of the repository.
3. Before uploading, verify that **Delete account** opens the direct verified deletion flow and that the privacy link works. Review the configured identity provider against App Review’s login requirements for the intended distribution path.
4. Archive the **Uchiva** scheme in Xcode for a generic iOS device. The archive includes the watch app. Use separate build numbers for subsequent uploads. Once the device checks are complete, choose the intended internal group in TestFlight.

[Apple internal TestFlight testing](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers/) · [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) · [Apple account deletion guidance](https://developer.apple.com/support/offering-account-deletion-in-your-app/)
