#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
xcodebuild -version
swift test

# Select an installed iPhone simulator from an available iOS runtime.
device_id=$(xcrun simctl list devices available --json | python3 -c '
import json, sys
runtimes = json.load(sys.stdin)["devices"]
for runtime in reversed(sorted(runtimes)):
    if ".iOS-" in runtime:
        for device in runtimes[runtime]:
            if device["name"].startswith("iPhone") and device["isAvailable"]:
                print(device["udid"])
                sys.exit(0)
sys.exit("No available iPhone simulator")
')
xcodebuild -project Uchiva.xcodeproj -scheme Uchiva \
  -destination "platform=iOS Simulator,id=$device_id" \
  -parallel-testing-enabled NO CODE_SIGNING_ALLOWED=NO test
xcodebuild -project Uchiva.xcodeproj -scheme UchivaWatch \
  -destination 'generic/platform=watchOS Simulator' CODE_SIGNING_ALLOWED=NO build
