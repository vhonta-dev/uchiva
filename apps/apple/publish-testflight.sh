#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
: "${APPLE_DISTRIBUTION_P12_BASE64:?Set the Apple Distribution certificate secret}"
: "${APPLE_DISTRIBUTION_P12_PASSWORD:?Set the Apple Distribution certificate password}"
: "${APPLE_IPHONE_PROFILE_BASE64:?Set the iPhone provisioning profile secret}"
: "${APPLE_WATCH_PROFILE_BASE64:?Set the Apple Watch provisioning profile secret}"
: "${APPLE_LIVE_ACTIVITY_PROFILE_BASE64:?Set the Live Activity widget provisioning profile secret}"
: "${APPLE_ASC_KEY_BASE64:?Set the App Store Connect API key secret}"
: "${APPLE_ASC_KEY_ID:?Set the App Store Connect API key ID secret}"
: "${APPLE_ASC_ISSUER_ID:?Set the App Store Connect issuer ID secret}"
: "${APPLE_TEAM_ID:?Set the Apple Developer team ID variable}"
: "${RUNNER_TEMP:?Run on a GitHub-hosted macOS runner}"
: "${RELEASE_VERSION:?Set the displayed version from the release tag}"

# Build numbers 1 and 2 were used before automated numbering. A rerun
# increments the second component so an already-uploaded build can be retried.
if [[ ! "$APPLE_BUILD_OFFSET" =~ ^(0|[1-9][0-9]*)$ ]]; then
  echo '::error::UCHIVA_APPLE_BUILD_OFFSET must be a nonnegative integer.'
  exit 1
fi
build_number="$((GITHUB_RUN_NUMBER + APPLE_BUILD_OFFSET)).$GITHUB_RUN_ATTEMPT"
echo "Apple version: $RELEASE_VERSION ($build_number)"

umask 077
release_dir=$(mktemp -d "$RUNNER_TEMP/uchiva-apple.XXXXXX")
keychain="$release_dir/release.keychain-db"
profiles_dir="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
iphone_profile_path=''
watch_profile_path=''
live_activity_profile_path=''
cleanup() {
  security delete-keychain "$keychain" >/dev/null 2>&1 || true
  if [[ -n "$iphone_profile_path" ]]; then rm -f -- "$iphone_profile_path"; fi
  if [[ -n "$watch_profile_path" ]]; then rm -f -- "$watch_profile_path"; fi
  if [[ -n "$live_activity_profile_path" ]]; then rm -f -- "$live_activity_profile_path"; fi
  rm -rf -- "$release_dir"
}
trap cleanup EXIT

printf '%s' "$APPLE_DISTRIBUTION_P12_BASE64" | base64 --decode > "$release_dir/distribution.p12"
printf '%s' "$APPLE_IPHONE_PROFILE_BASE64" | base64 --decode > "$release_dir/iphone.mobileprovision"
printf '%s' "$APPLE_WATCH_PROFILE_BASE64" | base64 --decode > "$release_dir/watch.mobileprovision"
printf '%s' "$APPLE_LIVE_ACTIVITY_PROFILE_BASE64" | base64 --decode > "$release_dir/liveactivity.mobileprovision"
printf '%s' "$APPLE_ASC_KEY_BASE64" | base64 --decode > "$release_dir/AuthKey.p8"
unset APPLE_DISTRIBUTION_P12_BASE64 APPLE_IPHONE_PROFILE_BASE64 APPLE_WATCH_PROFILE_BASE64 APPLE_LIVE_ACTIVITY_PROFILE_BASE64 APPLE_ASC_KEY_BASE64

keychain_password=$(openssl rand -hex 32)
security create-keychain -p "$keychain_password" "$keychain"
security set-keychain-settings -lut 3600 "$keychain"
security unlock-keychain -p "$keychain_password" "$keychain"
security import "$release_dir/distribution.p12" -P "$APPLE_DISTRIBUTION_P12_PASSWORD" \
  -k "$keychain" -T /usr/bin/codesign -T /usr/bin/security
security set-key-partition-list -S apple-tool:,apple: -s -k "$keychain_password" "$keychain"
security list-keychains -d user -s "$keychain"
unset APPLE_DISTRIBUTION_P12_PASSWORD keychain_password
rm -f -- "$release_dir/distribution.p12"

# Extract the exact profile UUID and verify the team, app ID, and distribution type.
profile_uuid() {
  local profile="$1" bundle_id="$2"
  security cms -D -i "$profile" -o "$release_dir/profile.plist"
  python3 - "$release_dir/profile.plist" "$APPLE_TEAM_ID" "$bundle_id" <<'PY'
import datetime, plistlib, sys, uuid
with open(sys.argv[1], "rb") as file:
    profile = plistlib.load(file)
team, bundle_id = sys.argv[2:]
entitlements = profile["Entitlements"]
if (team not in profile["TeamIdentifier"]
        or entitlements.get("application-identifier") != f"{team}.{bundle_id}"
        or entitlements.get("get-task-allow") is not False
        or "ProvisionedDevices" in profile
        or profile.get("ProvisionsAllDevices", False)
        or profile["ExpirationDate"] <= datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)):
    sys.exit(f"Expected a valid App Store Connect profile for {bundle_id}")
uuid.UUID(profile["UUID"])
print(profile["UUID"])
PY
}

iphone_bundle_id=dev.vhonta.uchiva.ios
watch_bundle_id="$iphone_bundle_id.watchkitapp"
live_activity_bundle_id="$iphone_bundle_id.liveactivity"
iphone_profile=$(profile_uuid "$release_dir/iphone.mobileprovision" "$iphone_bundle_id")
watch_profile=$(profile_uuid "$release_dir/watch.mobileprovision" "$watch_bundle_id")
live_activity_profile=$(profile_uuid "$release_dir/liveactivity.mobileprovision" "$live_activity_bundle_id")
mkdir -p "$profiles_dir"
iphone_profile_path="$profiles_dir/$iphone_profile.mobileprovision"
watch_profile_path="$profiles_dir/$watch_profile.mobileprovision"
live_activity_profile_path="$profiles_dir/$live_activity_profile.mobileprovision"
cp "$release_dir/iphone.mobileprovision" "$iphone_profile_path"
cp "$release_dir/watch.mobileprovision" "$watch_profile_path"
cp "$release_dir/liveactivity.mobileprovision" "$live_activity_profile_path"

archive="$release_dir/Uchiva.xcarchive"
xcodebuild -project Uchiva.xcodeproj -scheme Uchiva -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$archive" \
  DEVELOPMENT_TEAM="$APPLE_TEAM_ID" CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY='Apple Distribution' \
  UCHIVA_IPHONE_PROFILE="$iphone_profile" UCHIVA_WATCH_PROFILE="$watch_profile" \
  UCHIVA_LIVE_ACTIVITY_PROFILE="$live_activity_profile" \
  MARKETING_VERSION="$RELEASE_VERSION" CURRENT_PROJECT_VERSION="$build_number" archive

# Check that the signed archive contains the iPhone app, watch app, and Live Activity extension with matching versions.
iphone_app="$archive/Products/Applications/Uchiva.app"
watch_app="$iphone_app/Watch/UchivaWatch.app"
live_activity_appex="$iphone_app/PlugIns/UchivaLiveActivity.appex"
python3 - "$iphone_app" "$watch_app" "$live_activity_appex" \
  "$iphone_bundle_id" "$watch_bundle_id" "$live_activity_bundle_id" \
  "$RELEASE_VERSION" "$build_number" <<'PY'
import pathlib, plistlib, sys
iphone, watch, live_activity, iphone_id, watch_id, live_id, version, build = sys.argv[1:]
def info(bundle):
    with (pathlib.Path(bundle) / "Info.plist").open("rb") as file:
        return plistlib.load(file)
phone_info, watch_info, live_info = info(iphone), info(watch), info(live_activity)
if (phone_info["CFBundleIdentifier"] != iphone_id
        or watch_info["CFBundleIdentifier"] != watch_id
        or live_info["CFBundleIdentifier"] != live_id
        or watch_info["WKCompanionAppBundleIdentifier"] != iphone_id
        or phone_info["CFBundleVersion"] != build
        or watch_info["CFBundleVersion"] != build
        or live_info["CFBundleVersion"] != build
        or phone_info["CFBundleShortVersionString"] != version
        or watch_info["CFBundleShortVersionString"] != version
        or live_info["CFBundleShortVersionString"] != version):
    sys.exit("Archive must contain the paired iPhone app, watch app, and Live Activity extension with matching versions")
PY
codesign --verify --deep --strict "$iphone_app"

# Export directly to App Store Connect so the build is eligible for both TestFlight and App Store submission. Preserve the CI build number.
python3 - "$release_dir/ExportOptions.plist" "$APPLE_TEAM_ID" \
  "$iphone_bundle_id" "$iphone_profile" "$watch_bundle_id" "$watch_profile" \
  "$live_activity_bundle_id" "$live_activity_profile" <<'PY'
import plistlib, sys
path, team, iphone_id, iphone_profile, watch_id, watch_profile, live_id, live_profile = sys.argv[1:]
with open(path, "wb") as file:
    plistlib.dump({
        "method": "app-store-connect",
        "destination": "upload",
        "teamID": team,
        "signingStyle": "manual",
        "signingCertificate": "Apple Distribution",
        "provisioningProfiles": {
            iphone_id: iphone_profile,
            watch_id: watch_profile,
            live_id: live_profile,
        },
        "manageAppVersionAndBuildNumber": False,
    }, file)
PY
xcodebuild -exportArchive -archivePath "$archive" \
  -exportPath "$release_dir/export" -exportOptionsPlist "$release_dir/ExportOptions.plist" \
  -allowProvisioningUpdates -authenticationKeyPath "$release_dir/AuthKey.p8" \
  -authenticationKeyID "$APPLE_ASC_KEY_ID" -authenticationKeyIssuerID "$APPLE_ASC_ISSUER_ID"
