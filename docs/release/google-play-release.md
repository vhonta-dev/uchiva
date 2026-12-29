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

- Both APKs and both bundles use the finalized application ID `dev.vhonta.uchiva`. Shared Kotlin sources remain in `dev.vhonta.uchiva.shared`. Data Layer checks the application package and the installed APK signing certificate. A debug, sideload, or Play install can pair with another install carrying the same application ID and certificate. With Google-generated Play signing, replace both sideloaded Uchiva apps before testing the Play pair. Complete pending points before uninstalling. A certificate change requires uninstall/reinstall with fresh local state and phone sign-in. [Data Layer security](https://developer.android.com/training/wearables/data/overview) · [Wear packaging](https://developer.android.com/training/wearables/packaging)
- Mobile `play` and sideload `release` build against `https://uchiva.vhonta.dev`. Debug defaults there and accepts `-PuchivaApplicationSessionOrigin=https://<staging-host>`. Both apps explicitly disable cleartext. The phone uses HTTPS without automatically forwarding API requests on redirects. Wear uses Data Layer through the phone. Watch gesture diagnostics run in debug builds.
- Android signs in through Firebase Authentication (`vhonta-uchiva-auth` / `auth.uchiva.vhonta.dev`) using Android Credential Manager for Google and Firebase's managed Apple provider flow, then exchanges the Firebase ID token at `POST /api/session/bootstrap` for Uchiva application credentials stored in Android Keystore. Register the SHA-1 / SHA-256 certificate fingerprints for debug, sideload release, and Play App Signing in the Firebase Android app configuration so Google sign-in succeeds for each signing identity. The merged manifests use a private AndroidX startup provider at `dev.vhonta.uchiva.androidx-startup`. Google’s Play services activity and the live-scoring service are private. The phone listener services are exported for Wearable Data Layer dispatch; their intent filters restrict the wearable protocol paths. AndroidX’s exported profile installer receiver requires `android.permission.DUMP`.
- The production service runs as a single NestJS + React container on the shared Google Cloud K3s cluster behind Traefik HTTPS ingress at `https://uchiva.vhonta.dev`, backed by Cloud SQL PostgreSQL and private Google Cloud Storage. NestJS serves `/about`, `/privacy`, and `/delete-account` publicly and enforces default-deny application sessions across `/api`.

## Signing

| Key                           | Holder and use                                                                                                                |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Debug signing key             | Android tooling. Both local debug installs need the same debug signer.                                                        |
| Existing sideload signing key | The `release` APK build and tagged Android release workflow. Preserves sideload updates and can serve as the Play upload key. |
| Play upload key               | You keep it. Play verifies this certificate at upload. GitHub uses the existing Android release key for this role.            |
| Play app signing key          | Google Play signs the delivered phone and watch APKs with one enrolled key for the app.                                       |

Use the Google-generated Play app signing key on first upload to let the existing Android release key serve as the upload key. If you want in-place upgrades for existing sideloaded copies, review the Play App Signing option to import the existing app signing key before enrollment. Google recommends a separate upload key when you import the app signing key. If you already enrolled, compare the CI signer against the **Upload key certificate** in Play Console before uploading. Record SHA-1 and SHA-256 from the **App signing key certificate** and register them in the `vhonta-uchiva-auth` Firebase Android app so Play-delivered builds can sign in with Google. [Play App Signing](https://support.google.com/googleplay/android-developer/answer/9842756)

If you use a separate Play upload key for local builds, generate and back it up in private storage. `keytool` prompts for the password. PKCS#12 normally uses the same password for the store and key.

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

When `keyPassword` is omitted, the Play build uses `storePassword` for the key as well.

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

# With upload signing configured, build and verify both upload bundles
./gradlew --no-daemon :mobile:bundlePlay :wear:bundlePlay
python3 validate-play-bundles.py

# Existing signed sideload APKs, using the separate keystore.properties
./gradlew :mobile:assembleRelease :wear:assembleRelease
```

The unsigned and signed Play tasks write to the same output paths. The verifier checks the manifest, identity, version, SDK levels, bundled BSD notice, native libraries and both upload signatures. For runtime testing, use `bundletool build-apks --connected-device --device-id=SERIAL --bundle=PATH --output=PATH.apks` and then `bundletool install-apks --device-id=SERIAL --apks=PATH.apks`. Use the same APK signing key in both invocations for pairing. For a disposable local check, bundletool can sign the APKs with the local debug key. For Play signing and delivery, use the actual Internal Testing releases. [bundletool](https://developer.android.com/tools/bundletool) · [16 KB support](https://developer.android.com/guide/practices/page-sizes)

## Versioning and CI

The tagged workflow uses its GitHub Actions run number plus 2 as the release sequence, reserving sequences 1 and 2 for earlier builds. Each new run increases the sequence, and rerunning the same workflow run preserves it. For sequence _n_, the mobile code is `2n - 1` and the Wear code is `2n`. Each module's APK and AAB share its code. The displayed version name comes from the release tag date, such as `2026.12.8` for `v2026-12-08-14-35`. Each tagged release on the same day shares the displayed version and receives its own version codes.

The [Android release workflow](../../.github/workflows/android-release.yml) runs when you push a `v*` tag on a commit from `main`. It builds the phone and watch APKs and AABs together and verifies the four outputs. The `android-release` GitHub environment permits `v*` tags and provides the two signing secrets.

- `ANDROID_KEYSTORE_BASE64` contains the base64-encoded Android release keystore.
- `ANDROID_SIGNING_PROPERTIES` contains `storePassword`, `keyAlias`, and `keyPassword` if it differs from `storePassword`. The workflow supplies `storeFile` for the temporary keystore.

The `uchiva-android-release` artifact contains all four signed outputs and the license. The workflow attaches the APKs and license to the GitHub draft for the tag. Local builds default to the version name and sequence in `apps/android/gradle.properties`. Override them with `-PuchivaVersionName=VERSION -PuchivaReleaseSequence=N` and validate with `python3 validate-play-bundles.py --version-name VERSION --sequence N`. For manual Play uploads, use the signed bundles from a tagged workflow so the codes follow the same sequence.

## Publish to Internal Testing from GitHub

1. Enable the Google Play Android Developer API in a Google Cloud project and create a dedicated service account. In Play Console **Users and permissions**, invite that service account email. Grant it **View app information (read-only)** and **Release apps to testing tracks** for Uchiva. [Developer API setup](https://developers.google.com/android-publisher/getting_started) · [Play Console permissions](https://support.google.com/googleplay/android-developer/answer/9844686)
2. In GitHub **Settings → Environments → android-release**, add the complete service account key JSON as the **environment secret** `UCHIVA_PLAY_SERVICE_ACCOUNT_JSON`. Use the same `v*` tag rule as the signing job.
3. If this is the first Play release, leave `UCHIVA_PLAY_PUBLISH_INTERNAL` unset. After merging, check out the release commit from `main` and run `make release-tag`. Download the AABs from the `uchiva-android-release` Actions artifact. Enroll in Play App Signing and follow the [Mobile and Wear OS Internal Testing checklist](google-play-checklist.md#internal-testing) in Console. Google requires the first upload and app setup through Play Console. [Google Play Edits API](https://developers.google.com/android-publisher/edits)
4. Once both Internal Testing tracks are active and Play's upload certificate matches the release key, add the **environment variable** `UCHIVA_PLAY_PUBLISH_INTERNAL` with the value `true` in `android-release`. Each subsequent `v*` tag creates the GitHub draft and submits both AABs to Internal Testing in one Play edit. Check **Publishing overview** for review and rollout status. If the publishing job fails after a successful build and draft release, rerun the failed job to reuse the same signed artifact.

## Production and staging operator checks

1. Confirm the deployed Uchiva container digest on K3s, Traefik HTTPS routing for `https://uchiva.vhonta.dev`, pending PostgreSQL migrations applied under the migration role, and runtime health at `/api/health` and `/api/db/health`.
2. Verify Firebase Authentication (`vhonta-uchiva-auth`) has Google and Apple providers enabled, the branded auth domain `auth.uchiva.vhonta.dev` is healthy, and the Play App Signing and release SHA fingerprints are registered for `dev.vhonta.uchiva`. Confirm testers and review accounts can sign in and create a player profile.
3. Review the [privacy publication instructions](privacy-policy.md). In a signed-out browser, verify anonymous HTTPS `200` responses for `/about`, `/privacy`, and `/delete-account`, confirm the effective date and support links, and verify `/api/me` returns `401` without a session. [Account deletion runbook](account-deletion.md)
4. On both Play-installed apps verify the same signing certificate, initial pairing, Google and Apple Firebase sign-in, immediate access after profile creation, scoring, live updates, and logout. Use a test competition and the [Wear checklist](google-play-checklist.md#wear-os-device-test).

## Preparation validation

- Both Debug and Play variants passed Android lint and unit tests. The existing sideload APKs assembled and passed `apksigner verify`.
- Both unsigned bundles passed bundletool and manifest checks. Both also built with a disposable validation key and passed matching-signature checks. The 64-bit ELF segments and APK ZIP alignment passed 16 KB checks.
- Repository checks, the production container build, container smoke test against isolated PostgreSQL, and responsive browser checks of `/about`, `/privacy`, and `/delete-account` verify the web and API bundle. Full authenticated phone-to-Wear Data Layer testing, Play-delivered signatures, Android 16 edge-to-edge runtime behavior, 16 KB device runtime, TalkBack, and physical-watch battery measurements remain device checks.
