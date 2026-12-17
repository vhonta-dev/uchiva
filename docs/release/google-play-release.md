# Uchiva Google Play release

Verified against Google’s documentation on 16 December 2026. Start with the [upload checklist](google-play-checklist.md). Use one free app record with two artifacts and keep the first rollout on Internal Testing.

|                                            | Phone                                                           | Wear OS                                                     |
| ------------------------------------------ | --------------------------------------------------------------- | ----------------------------------------------------------- |
| Gradle module                              | `:mobile`                                                       | `:wear`                                                     |
| Application ID                             | `dev.vhonta.uchiva`                                             | `dev.vhonta.uchiva`                                         |
| Namespace                                  | `dev.vhonta.uchiva.mobile`                                      | `dev.vhonta.uchiva.wear`                                    |
| Launcher label                             | Uchiva                                                          | Uchiva                                                      |
| Minimum / target / compile SDK             | 26 / 36 / 36                                                    | 30 / 36 / 36                                                |
| First local build version                  | 0.1.0 (1)                                                       | 0.1.0 (2)                                                   |
| Play artifact, relative to repository root | `apps/android/mobile/build/outputs/bundle/play/mobile-play.aab` | `apps/android/wear/build/outputs/bundle/play/wear-play.aab` |

From 31 August 2026, Play requires target 36 for new phone submissions and 35 for Wear OS. Wear already targets 36 and keeps that target. The build uses AGP 8.13.2, checksum-pinned Gradle 8.13, Kotlin 2.2.21 and Java/Kotlin JVM target 17. Use JDK 17 or newer, SDK Platform 36 and Build Tools 35.0.0. Existing AndroidX dependencies meet the inspected build requirements. Both production variants have minification disabled. [Target API policy](https://support.google.com/googleplay/android-developer/answer/11926878) · [AGP compatibility](https://developer.android.com/build/releases/agp-8-13-0-release-notes)

Wear uses Uchiva header navy (`#15243E`) on interactive screens and black in ambient mode and on the app-icon splash. Google’s WO-V13 quality criterion calls for a black app background, so the interactive navy may be flagged during Wear OS form-factor review. The game selection and management lists show a scroll indicator during scrolling. Swipe-to-dismiss is suppressed during live point entry to prevent accidental exits. Back and the management page's **Games** action still leave the live view. Verify navigation during form-factor review. [Wear app quality](https://developer.android.com/docs/quality-guidelines/wear-app-quality)

## Identity and production configuration

- Both APKs and both bundles use the finalized application ID. Shared Kotlin sources remain in `dev.vhonta.uchiva.shared`. Data Layer checks the application package and the installed APK signing certificate. A debug, sideload, or Play install can pair with another install carrying the same application ID and certificate. With Google-generated Play signing, replace both sideloaded Uchiva apps before testing the Play pair. Complete pending points before uninstalling. A certificate change requires uninstall/reinstall with fresh local state and phone sign-in. Older Ping Pong installs under `dev.vhonta.pingpong` can sit alongside Uchiva. After signing in with the same invited email, existing server-side profiles and history remain available. [Data Layer security](https://developer.android.com/training/wearables/data/overview) · [Wear packaging](https://developer.android.com/training/wearables/packaging)
- Mobile `play` and sideload `release` build against `https://uchiva.vhonta.dev`. Debug defaults there and accepts `-PuchivaApplicationSessionOrigin=https://<staging-host>`. The existing empty debug override still uses the production host with application-session mode disabled for compatibility. Both apps explicitly disable cleartext. The phone uses HTTPS without automatically forwarding API requests on redirects. Wear uses Data Layer through the phone. Watch gesture diagnostics run in debug builds.
- Android signs in through Cloudflare Access Managed OAuth and returns to `dev.vhonta.uchiva:/oauth/callback`. Its intent filter registers that callback prefix and the app checks the exact callback, OAuth state and PKCE. The repository has no verified HTTPS App Links, Firebase project, Google Services plugin, Google Sign-In client ID or app-certificate allowlist. The merged manifests use a private AndroidX startup provider at `dev.vhonta.uchiva.androidx-startup`. Google’s Play services activity and the live-scoring service are private. The phone listener services are exported for Wearable Data Layer dispatch; their intent filters restrict the wearable protocol paths. AndroidX’s exported profile installer receiver requires `android.permission.DUMP`. Cloudflare’s dynamic OAuth registration uses the exact redirect and the resource `https://uchiva.vhonta.dev/api/session/access`. [Cloudflare Managed OAuth](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/managed-oauth/)
- The Worker `uchiva` serves the custom domain with public Worker Static Assets and private NestJS forwarding. Requests with a browser origin must match it for API mutations. Container HTTP, internal DNS labels and local Vite proxy addresses are server/development transport. Worker bindings, D1/R2 identities, Durable Object class names, session cookies/JWT claims, private HTTP names and headers, and Wear capabilities/paths retain legacy Ping Pong identifiers for compatibility. The older hostname and package history are described in the [migration runbook](../../UCHIVA-MIGRATION.md).
- The repository config enables query-string redaction for Worker logs and traces on the next approved deploy. Verify the effective observability settings and retention as part of the privacy review. [Wrangler observability](https://developers.cloudflare.com/workers/wrangler/configuration/#observability)
- Read-only production checks on 16 December returned HTTPS 200 for `/about`, `{"enabled":true}` for `GET /api/session/config`, HTTP 200 OAuth resource metadata for the exact resource and Access issuer, and HTTP 401 for a signed-out `GET /api/health`. The current Access invitations, effective audience, callback enrollment, authenticated API/DB health and Play-installed sign-in still need operator/device verification.

## Signing

| Key                           | Holder and use                                                                                                              |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Debug signing key             | Android tooling. Both local debug installs need the same debug signer.                                                      |
| Existing sideload signing key | The legacy `release` APK build and GitHub release workflow. Preserves updates for installations already signed by that key. |
| Dedicated upload key          | You keep it. Use it for both Play bundles and the `google-play-upload` GitHub environment. Play verifies it at upload.      |
| Play app signing key          | Google Play signs the delivered phone and watch APKs with one enrolled key for the app.                                     |

Use the Google-generated Play app signing key for the first upload unless preserving in-place upgrades for existing sideloaded copies is a deliberate decision. In that case, review the Play App Signing option to import the existing app signing key before enrollment. Use a separate upload key in either case. In Play Console open **Test and release → Setup → App signing** or **App integrity → App signing**. Record SHA-1 and SHA-256 from the **App signing key certificate**. The **Upload key certificate** fingerprint serves a different purpose. Use the app signing certificate for any future API/OAuth registration or Digital Asset Links that require an installed APK fingerprint. Current Cloudflare custom-scheme OAuth needs the redirect and resource above. [Play App Signing](https://support.google.com/googleplay/android-developer/answer/9842756)

Generate and back up a dedicated key in private storage. `keytool` prompts for the password. PKCS#12 normally uses the same password for the store and key.

```sh
umask 077
mkdir -p "$HOME/.uchiva-signing"
keytool -genkeypair -v -storetype PKCS12 \
  -keystore "$HOME/.uchiva-signing/uchiva-play-upload.p12" \
  -alias uchiva-play-upload -keyalg RSA -keysize 2048 -validity 10000
keytool -exportcert -rfc -keystore "$HOME/.uchiva-signing/uchiva-play-upload.p12" \
  -alias uchiva-play-upload -file "$HOME/.uchiva-signing/uchiva-play-upload-cert.pem"
```

Provide credentials from a password manager as environment variables, or create ignored `apps/android/play-upload.properties` with file mode 600. Use an absolute store path or a path relative to `apps/android`. Keep the private key and passwords in a backed-up password manager/private store. The PEM from `-exportcert` contains the public certificate.

| Environment variable           | Ignored properties key |
| ------------------------------ | ---------------------- |
| `UCHIVA_UPLOAD_STORE_FILE`     | `storeFile`            |
| `UCHIVA_UPLOAD_STORE_PASSWORD` | `storePassword`        |
| `UCHIVA_UPLOAD_KEY_ALIAS`      | `keyAlias`             |
| `UCHIVA_UPLOAD_KEY_PASSWORD`   | `keyPassword`          |

## Build and validate

Run Gradle from `apps/android`. Set `ANDROID_HOME` to your SDK path and set `JAVA_HOME` if needed. Install [bundletool](https://github.com/google/bundletool/releases/tag/1.18.3) 1.18.3 and set `BUNDLETOOL_JAR` to its absolute path.

```sh
cd apps/android
export JAVA_HOME="$(./jdk-home)"
export PATH="$JAVA_HOME/bin:$PATH"

# Debug APKs, tests and lint
./gradlew :mobile:assembleDebug :wear:assembleDebug
./gradlew :mobile:testDebugUnitTest :wear:testDebugUnitTest
./gradlew :mobile:lintDebug :wear:lintDebug

# Test and lint the production-code Play variants with no upload key
./gradlew :mobile:testPlayUnitTest :wear:testPlayUnitTest :mobile:lintPlay :wear:lintPlay

# Optional unsigned bundle validation before provisioning credentials
./gradlew -PuchivaUnsignedPlay=true :mobile:bundlePlay :wear:bundlePlay
python3 validate-play-bundles.py --unsigned

# With dedicated credentials configured, build and verify both upload bundles
./gradlew --no-daemon :mobile:bundlePlay :wear:bundlePlay
python3 validate-play-bundles.py

# Existing signed sideload APKs, using the separate keystore.properties
./gradlew :mobile:assembleRelease :wear:assembleRelease
```

The unsigned and signed Play tasks write to the same output paths. The verifier checks the manifest, identity, version, SDK levels, bundled BSD notice, native libraries and both upload signatures. For runtime testing, use `bundletool build-apks --connected-device --device-id=SERIAL --bundle=PATH --output=PATH.apks` and then `bundletool install-apks --device-id=SERIAL --apks=PATH.apks`. Use the same APK signing key in both invocations for pairing. For a disposable local check, bundletool can sign the APKs with the local debug key. For Play signing and delivery, use the actual Internal Testing releases. [bundletool](https://developer.android.com/tools/bundletool) · [16 KB support](https://developer.android.com/guide/practices/page-sizes)

## Versioning and CI

`apps/android/gradle.properties` holds the shared version name and release sequence. For sequence _n_, the mobile code is `2n - 1` and the Wear code is `2n`. Play requires uniqueness across both form factors. Compare against all codes in **Latest releases and bundles** before first and subsequent uploads. Once a code is uploaded, promote that same artifact between tracks or use a new code. Update the version name for the next user-visible release and increase the sequence for a new local upload. Pass a local override as `-PuchivaReleaseSequence=N` and verify with `python3 validate-play-bundles.py --sequence N`.

The [Google Play bundles workflow](../../.github/workflows/google-play-bundles.yml) runs only on manual dispatch for `main`. Set up the GitHub `google-play-upload` environment and restrict deployments to `main`. Add these environment secrets.

- `UCHIVA_UPLOAD_STORE_BASE64` contains the base64-encoded upload keystore.
- `UCHIVA_UPLOAD_STORE_PASSWORD`, `UCHIVA_UPLOAD_KEY_ALIAS` and `UCHIVA_UPLOAD_KEY_PASSWORD` match the signing table.

The first local sequence is 1. Each fresh CI dispatch adds its monotonically increasing GitHub run number to the checked-in base sequence. Keep the base sequence nondecreasing. After any out-of-band local upload, raise the checked-in base to at least that local sequence before the next CI dispatch. A rerun of an existing run reproduces its codes. Start a fresh run for a new upload. CI tests, lints, builds and validates both signed bundles and stores the pair under an artifact name that includes both version codes. Download the files and upload manually in Console.

## Production and staging operator checks

1. In **Workers & Pages → uchiva → Settings → Domains & Routes**, confirm the sole custom domain `uchiva.vhonta.dev` and its Cloudflare-managed DNS/TLS. In **Settings → Variables and Secrets**, verify the application-session origin, Access issuer and Uchiva application audience. Confirm bindings and the D1 migration ledger. For the voice retirement, first put the voice-free build into service. Check the retired API paths, then apply the forward migration that drops the stored aliases. The voice-free build supports the pre- and post-migration schema.
2. In **Zero Trust → Access controls → Applications**, confirm the application protects `/auth/access` and `/api/session/access`. Check the invitation Allow policy, configured identity provider(s), Managed OAuth, dynamic client registration and exact allowed redirect `dev.vhonta.uchiva:/oauth/callback`. Add tester and reviewer identities explicitly where needed. Keep the existing private boundaries.
3. Set the build variables in the [privacy publication instructions](privacy-policy.md) and deploy through the existing Worker pipeline after migration `0017_account_deletion.sql` is applied. If a parent Access policy covers all paths, add public path overrides for `/privacy` and `/delete-account` alongside `/about` and `/about-assets/*`. Keep sign-in and deletion mutations authenticated. Confirm the public support links, effective date and scheduler. Verify anonymous HTTPS responses for the public paths and API/DB health as an invited user. [Deployment guide](../../README.md#publish-the-public-showcase) · [Account deletion runbook](account-deletion.md) · [Access path rules](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/app-paths/)
4. On both Play-installed apps verify the same signing certificate, initial pairing, callback after browser sign-in, profile registration/recovery, scoring and logout. Use a test competition and the [Wear checklist](google-play-checklist.md#wear-os-device-test).

## Preparation validation

- Both Debug and Play variants passed Android lint and unit tests, with 2 mobile and 26 Wear unit tests for each variant. Lint reports advisory findings, including the deliberate live-game swipe behavior and adaptive icon and dependency suggestions. The existing sideload APKs assembled and passed `apksigner verify`.
- Both unsigned bundles passed bundletool and manifest checks. Both also built with a disposable validation key and passed matching-signature checks. The only packaged shared library was `libandroidx.graphics.path.so`, present in `armeabi-v7a`, `arm64-v8a`, `x86` and `x86_64` in each bundle. The 64-bit ELF segments and APK ZIP alignment passed 16 KB checks. Build output directories were restored to unsigned AABs after validation.
- The APKs generated from the bundles installed and launched on an API 35 phone emulator and a 192 dp round API 35 watch emulator. The phone resolved the expected OAuth callback and rejected a different path. With an isolated fictional-data fixture, the watch rendered live and finished games, handled scoring and a queued point after reconnection, and stopped the live service on completion. The small scoreboard was checked at default and 1.3× font scale.
- Repository checks, the production container build, Wrangler dry run, and responsive browser checks of `/about` and `/privacy` succeeded locally. Full authenticated phone-to-Wear Data Layer testing, Play-delivered signatures, Android 16 edge-to-edge runtime behavior, 16 KB device runtime, TalkBack and physical-watch battery measurements remain device checks.
