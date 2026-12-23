#!/usr/bin/env python3
import argparse
import os
from pathlib import Path
import re
import struct
import subprocess
from xml.etree import ElementTree
from zipfile import ZipFile


ANDROID = "{http://schemas.android.com/apk/res/android}"
ROOT = Path(__file__).resolve().parent


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def run(*command):
    return subprocess.check_output(command, text=True)


def verify_wear_capabilities(bundle, bundletool, module):
    expected = (
        ("ping_pong_invitation_phone", "ping_pong_scoreboard_phone_v1")
        if module == "mobile" else ("uchiva_two_watch_scoring",)
    )
    capabilities = run("java", "-jar", bundletool, "dump", "resources", f"--bundle={bundle}",
                       "--resource=array/android_wear_capabilities", "--values")
    for capability in expected:
        require(f'"{capability}"' in capabilities, f"{bundle}: missing Wear Data Layer capability {capability}")
    print(f"{module}: Wear Data Layer capabilities preserved.")


def verify_native_libraries(bundle, bundletool):
    with ZipFile(bundle) as archive:
        libraries = {
            entry: archive.read(entry)
            for entry in archive.namelist()
            if re.fullmatch(r"[^/]+/lib/[^/]+/[^/]+\.so", entry)
        }
    if not libraries:
        print(f"{bundle.name}: no native libraries")
        return
    config = run("java", "-jar", bundletool, "dump", "config", f"--bundle={bundle}")
    require("PAGE_ALIGNMENT_16K" in config, f"{bundle}: expected 16 KB APK ZIP alignment")
    for path, library in sorted(libraries.items()):
        module, _, abi, name = path.split("/")
        if abi in {"armeabi-v7a", "x86"}:
            counterpart = "arm64-v8a" if abi == "armeabi-v7a" else "x86_64"
            require(f"{module}/lib/{counterpart}/{name}" in libraries, f"{path}: missing {counterpart} library")
            continue
        require(abi in {"arm64-v8a", "x86_64"}, f"{path}: unsupported ABI")
        require(library.startswith(b"\x7fELF\x02\x01"), f"{path}: expected little-endian 64-bit ELF")
        header_offset = struct.unpack_from("<Q", library, 32)[0]
        header_size, header_count = struct.unpack_from("<HH", library, 54)
        load_alignments = [
            struct.unpack_from("<Q", library, offset + 48)[0]
            for offset in range(header_offset, header_offset + header_size * header_count, header_size)
            if struct.unpack_from("<I", library, offset)[0] == 1
        ]
        require(load_alignments and min(load_alignments) >= 16384, f"{path}: ELF load segment is below 16 KB")
    print(f"{bundle.name}: 64-bit ABI coverage and 16 KB alignment verified ({len(libraries)} libraries)")


def signing_fingerprint(bundle):
    locale = ("-J-Duser.language=en", "-J-Duser.country=US")
    verification = run("jarsigner", *locale, "-verify", str(bundle))
    require("jar verified." in verification and "unsigned entries" not in verification.lower(),
            f"{bundle}: AAB must have a valid signature covering all entries")
    certificate = run("keytool", *locale, "-printcert", "-jarfile", str(bundle))
    certificate_owners = re.findall(r"^Owner: (.+)$", certificate, re.MULTILINE)
    require(not any("cn=android debug" in owner.lower() for owner in certificate_owners),
            f"{bundle}: debug signing certificate")
    fingerprint = re.search(r"^\s*SHA256: ([0-9A-F:]+)$", certificate, re.MULTILINE)
    require(fingerprint is not None, f"{bundle}: signing certificate fingerprint missing")
    return fingerprint.group(1)


def verify_bundle(module, minimum_sdk, version_code, version_name, args):
    bundle = ROOT / module / "build/outputs/bundle/play" / f"{module}-play.aab"
    run("java", "-jar", args.bundletool, "validate", f"--bundle={bundle}")
    manifest = ElementTree.fromstring(run("java", "-jar", args.bundletool, "dump", "manifest", f"--bundle={bundle}"))
    require(manifest.get("package") == "dev.vhonta.uchiva", f"{bundle}: unexpected application ID")
    require(manifest.get(ANDROID + "versionCode") == str(version_code), f"{bundle}: unexpected version code")
    require(manifest.get(ANDROID + "versionName") == version_name, f"{bundle}: unexpected version name")
    sdk = manifest.find("uses-sdk")
    require(sdk.get(ANDROID + "minSdkVersion") == str(minimum_sdk), f"{bundle}: unexpected minimum SDK")
    require(sdk.get(ANDROID + "targetSdkVersion") == "36", f"{bundle}: unexpected target SDK")

    app = manifest.find("application")
    require(app.get(ANDROID + "debuggable") != "true", f"{bundle}: debuggable build")
    require(app.get(ANDROID + "usesCleartextTraffic") == "false", f"{bundle}: cleartext traffic enabled")
    retired_manifest_names = {
        "android.permission.RECORD_AUDIO",
        "android.hardware.microphone",
        "android.intent.action.TTS_SERVICE",
    }
    for element in manifest.iter():
        name = element.get(ANDROID + "name", "")
        path = element.get(ANDROID + "path", "")
        require(name not in retired_manifest_names and not name.endswith(".WatchVoiceService")
                and not path.startswith("/ping-pong/voice/"),
                f"{bundle}: retired microphone or voice component")
    watch = manifest.find(f"uses-feature[@{ANDROID}name='android.hardware.type.watch']")
    standalone = app.find(f"meta-data[@{ANDROID}name='com.google.android.wearable.standalone']")
    if module == "wear":
        require(watch is not None and watch.get(ANDROID + "required", "true") == "true",
                f"{bundle}: must require watch hardware")
        require(standalone is not None and standalone.get(ANDROID + "value") == "false",
                f"{bundle}: must be a companion app")
    else:
        require(watch is None and standalone is None, f"{bundle}: wearable manifest in mobile bundle")
    with ZipFile(bundle) as archive:
        require("base/assets/LICENSE" in archive.namelist(), f"{bundle}: BSD license notice missing")
        if module == "mobile":
            require(any(b"https://uchiva.vhonta.dev" in archive.read(entry)
                        for entry in archive.namelist() if entry.startswith("base/dex/")),
                    f"{bundle}: production origin missing")

    print(f"{module}: dev.vhonta.uchiva {version_name} ({version_code}), min SDK {minimum_sdk}, target SDK 36")
    verify_wear_capabilities(bundle, args.bundletool, module)
    verify_native_libraries(bundle, args.bundletool)
    if args.unsigned:
        with ZipFile(bundle) as archive:
            require(not any(re.fullmatch(r"META-INF/[^/]+\.SF", entry) for entry in archive.namelist()),
                    f"{bundle}: expected an unsigned bundle")
        return None
    return signing_fingerprint(bundle)


def verify_release_apk(module, version_code, version_name, bundle_signer, build_tools):
    apk = ROOT / module / "build/outputs/apk/release" / f"{module}-release.apk"
    badging = run(build_tools / "aapt2", "dump", "badging", str(apk))
    package = re.search(r"^package: name='([^']+)' versionCode='([^']+)' versionName='([^']+)'",
                        badging, re.MULTILINE)
    require(package is not None and package.groups() == ("dev.vhonta.uchiva", str(version_code), version_name),
            f"{apk}: application ID or version differs from the Play bundle")
    certificates = run(build_tools / "apksigner", "verify", "--print-certs", str(apk))
    signer = re.search(r"^Signer #1 certificate SHA-256 digest: ([0-9a-f]{64})$", certificates,
                       re.MULTILINE | re.IGNORECASE)
    require(signer is not None and signer.group(1).lower() == bundle_signer.replace(":", "").lower(),
            f"{apk}: signing certificate differs from the Play bundle")
    print(f"{module}: APK and AAB share the same application ID, version, and release certificate.")


def main():
    parser = argparse.ArgumentParser(description="Validate the two Uchiva Play app bundles.")
    parser.add_argument("--bundletool", default=os.environ.get("BUNDLETOOL_JAR"), help="Path to Google's bundletool JAR")
    parser.add_argument("--sequence", type=int, help="Override the release sequence from gradle.properties")
    parser.add_argument("--version-name", help="Override the displayed version from gradle.properties")
    parser.add_argument("--unsigned", action="store_true", help="Validate deliberately unsigned local builds")
    parser.add_argument("--apk-build-tools", type=Path, help="Android Build Tools directory for verifying matching release APKs")
    args = parser.parse_args()
    if not args.bundletool:
        parser.error("set BUNDLETOOL_JAR or supply --bundletool")
    if args.unsigned and args.apk_build_tools:
        parser.error("matching release APKs require signed bundles")
    properties = dict(
        line.split("=", 1) for line in (ROOT / "gradle.properties").read_text().splitlines()
        if line.startswith(("uchivaVersionName=", "uchivaReleaseSequence="))
    )
    sequence = args.sequence if args.sequence is not None else int(properties["uchivaReleaseSequence"])
    version_name = args.version_name if args.version_name is not None else properties["uchivaVersionName"]
    mobile = verify_bundle("mobile", 26, 2 * sequence - 1, version_name, args)
    wear = verify_bundle("wear", 30, 2 * sequence, version_name, args)
    if not args.unsigned:
        require(mobile == wear, "Mobile and Wear OS bundles have different upload certificates")
        print("Both AABs have the same valid upload signature.")
    if args.apk_build_tools:
        verify_release_apk("mobile", 2 * sequence - 1, version_name, mobile, args.apk_build_tools)
        verify_release_apk("wear", 2 * sequence, version_name, wear, args.apk_build_tools)


if __name__ == "__main__":
    main()
