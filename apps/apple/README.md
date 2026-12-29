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

The default API origin is `https://uchiva.vhonta.dev`. Use an isolated, trusted HTTPS candidate by overriding `UCHIVA_API_ORIGIN` without a trailing slash. The iPhone uses the registered `dev.vhonta.uchiva.ios` Firebase client configuration in `iPhone/GoogleService-Info.plist`, Google Sign-In, and the Sign in with Apple capability. The app ID and provisioning profile must have the Apple capability enabled. Refresh the provisioning profile after changing capabilities. The Google callback scheme is the registered reversed Google client ID in `Configuration/iPhone.plist`; the Firebase project is `vhonta-uchiva-auth` and the branded auth domain is `auth.uchiva.vhonta.dev`. These client identifiers are public SDK configuration.

Test both providers. Verify an approved returning player sees their existing profile, a new player can view scores immediately after creating their profile, a rejected or suspended account cannot view scores, and provider cancellation leaves the app signed out. A returning player using an Apple relay address that does not match the existing profile should contact the Uchiva owner for verified linking. The Firebase ID token is exchanged for Uchiva's application credentials and the app stores the latter in Keychain. Sign out from the iPhone and verify that the player's separate web session still works. Verify an offline sign-in failure can be retried, relaunch after registration and session renewal, and open the account deletion page for fresh ownership verification.

## Paired match verification

Use fictional players on the staging origin. Start a game on iPhone, open it from the watch offer, then invite the second player and open the exact invitation on their phone. Confirm that the Apple apps and another signed-in client show the same score, next server, correction, and rematch.

Repeat with the iPhone locked and the debugger detached. Tap for the wearer, swipe left for the opponent, and hold and release to undo the last rally. Lower and raise the watch between points and confirm inactive touches do not score. Disconnect the phone, record points on the watch, and reconnect. Verify that each queued point saves once and that signing out or switching accounts prevents previous queued actions from syncing into the new session.

## Internal TestFlight preparation

1. Select the same Apple Developer team for the **Uchiva** and **UchivaWatch** targets. Use the iPhone bundle ID for the App Store Connect record and keep the watch bundle ID under that prefix. Install a development-signed build on the paired devices before archiving.
2. Set `UCHIVA_API_ORIGIN` for the intended tester environment and verify its callback allowlist with a staging account. Keep signing identities and test accounts out of the repository.
3. Before uploading, verify that **Delete account** opens the direct verified deletion flow and that the privacy link works. Review the configured identity provider against App Review’s login requirements for the intended distribution path.
4. Archive the **Uchiva** scheme in Xcode for a generic iOS device. The archive includes the watch app. Use separate build numbers for subsequent uploads. Once the device checks are complete, choose the intended internal group in TestFlight.

[Apple internal TestFlight testing](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers/) · [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) · [Apple account deletion guidance](https://developer.apple.com/support/offering-account-deletion-in-your-app/)

## Automatic internal TestFlight releases

The [Apple release workflow](../../.github/workflows/apple-release.yml) uses the same `v*` tags as Android and verifies that the tagged commit is on `main`. Run `make release-tag` from the repository root to release both platforms. On a GitHub-hosted macOS runner the workflow runs the Swift tests, iPhone XCTest suite, and watch simulator build, then signs one iPhone archive containing both apps and uploads it to App Store Connect (available for TestFlight and manual App Store submission). The regular CI workflow also runs `bash apps/apple/check.sh` without signing credentials.

### One-time App Store Connect and signing setup

1. In [Apple Developer Identifiers](https://developer.apple.com/account/resources/identifiers/list), register the explicit app IDs `dev.vhonta.uchiva.ios`, `dev.vhonta.uchiva.ios.watchkitapp`, and `dev.vhonta.uchiva.ios.liveactivity` under the same team. In [App Store Connect Apps](https://appstoreconnect.apple.com/apps), use the existing Uchiva iOS app record or create it with the iPhone app ID. The watch app and Live Activity extension are included in that record.
2. In Xcode **Settings → Accounts → your team → Manage Certificates**, create or reuse an **Apple Distribution** signing identity. Export it with its private key as a password-protected `.p12` in Keychain Access under **My Certificates**. A cloud-managed certificate cannot be exported; use a locally managed distribution identity for CI. [Apple signing identities](https://developer.apple.com/documentation/xcode/sharing-your-teams-signing-certificates)
3. In [Apple Developer Profiles](https://developer.apple.com/account/resources/profiles/list), create three **App Store Connect** distribution provisioning profiles, one for each app ID. Select the same distribution certificate in all three, then download all three `.mobileprovision` files. [Create a distribution profile](https://developer.apple.com/help/account/provisioning-profiles/create-an-app-store-provisioning-profile/)
4. Open [App Store Connect Users and Access → Integrations](https://appstoreconnect.apple.com/access/integrations/api). If necessary, request API access as Account Holder. Create a team API key with the **Developer** role, download its `AuthKey_*.p8`, and copy the Key ID and Issuer ID. A Developer key can upload builds. Team keys cover all apps in the account. [API key setup](https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-api/) · [Upload permissions](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/)
5. In Uchiva's **TestFlight → Internal Testing**, create or reuse the intended group, enable **Enable automatic distribution**, and add the eligible testers. [Internal testing setup](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers/)

### GitHub environment

Use the existing [android-release environment](https://github.com/vitaliihonta/uchiva/settings/environments), restricted to `v*` tags. Add the following **environment secrets**. On macOS, `base64 -i path/to/file | pbcopy` copies a file's Base64 representation to the clipboard for pasting into GitHub.

| Secret                               | Value                                                                        |
| ------------------------------------ | ---------------------------------------------------------------------------- |
| `APPLE_DISTRIBUTION_P12_BASE64`      | Base64 of the distribution signing identity `.p12`                           |
| `APPLE_DISTRIBUTION_P12_PASSWORD`    | Password chosen when exporting the `.p12`                                    |
| `APPLE_IPHONE_PROFILE_BASE64`        | Base64 of the iPhone App Store Connect provisioning profile                  |
| `APPLE_WATCH_PROFILE_BASE64`         | Base64 of the Apple Watch App Store Connect provisioning profile             |
| `APPLE_LIVE_ACTIVITY_PROFILE_BASE64` | Base64 of the Live Activity extension App Store Connect provisioning profile |
| `APPLE_ASC_KEY_BASE64`               | Base64 of the downloaded App Store Connect `.p8` key                         |
| `APPLE_ASC_KEY_ID`                   | Key ID shown for the team API key                                            |
| `APPLE_ASC_ISSUER_ID`                | Issuer ID shown on the Team Keys page                                        |

Add these **environment variables**.

| Variable                        | Value                                                                                                                                                  |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `APPLE_TEAM_ID`                 | Membership Team ID (in [Apple Developer membership details](https://developer.apple.com/account#MembershipDetailsCard))                                |
| `UCHIVA_APPLE_BUILD_OFFSET`     | Optional integer, default `2`. Set to at least the highest first component of any previously uploaded Apple build number before enabling the workflow. |
| `UCHIVA_APPLE_PUBLISH_INTERNAL` | `true` when the profiles, certificate, API key, and internal group are ready                                                                           |

The displayed version comes from the release tag date, such as `2026.12.8` for `v2026-12-08-14-35`, and matches the Android version. Local builds use `MARKETING_VERSION` in `Configuration/Apple.xcconfig`. CI assigns the build number to both targets as `(GitHub run number + offset).run attempt`, beginning above the manual builds. A job retry uses a new build number. For manual TestFlight uploads, use a build number below the next CI sequence or increase the offset before the next tagged release.

The iPhone plist declares no non-exempt encryption. Uchiva uses Apple operating-system APIs for HTTPS, Keychain and OAuth cryptography. Reassess this declaration if the app incorporates other encryption. [Apple export compliance documentation](https://developer.apple.com/help/app-store-connect/reference/app-information/export-compliance-documentation-for-encryption/)

After the first successful upload, wait for Apple processing and confirm the build reaches the internal TestFlight group automatically and appears selectable in App Store Connect. Install it through TestFlight on a paired iPhone and watch and perform the staging and paired match checks above. The release step cleans up its temporary signing material and uploads directly to App Store Connect.
