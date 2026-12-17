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

## Staging sign-in

The default API origin is `https://uchiva.vhonta.dev`. Override the `UCHIVA_API_ORIGIN` build setting for a staging gateway that supports Uchiva application sessions. Use the exact HTTPS origin without a trailing slash. Add the exact redirect URI `dev.vhonta.uchiva.ios:/oauth/callback` to **Allowed redirect URIs** on the Cloudflare Access application protecting `/api/session/access`. If you override the app's bundle ID, register that ID as the callback scheme instead.

Follow the [staging environment instructions](../../README.md#stage-uchiva-application-sessions) for isolation. Verify that an approved returning player sees their existing profile, a new player reaches registration, and denying or canceling sign-in leaves the iPhone signed out. Sign out from the iPhone and verify that the player's separate web session still works.
