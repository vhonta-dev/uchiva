#!/usr/bin/env bash
# Temporary helper to capture iPhone + Apple Watch screenshots on a Mac with Xcode,
# refresh framed-apple-devices.png + App Store store visuals, and optionally commit & push.
#
# Usage:
#   ./scripts/capture-apple-screenshots.sh [--skip-check] [--push]
#
# Flags:
#   --skip-check   Skip ./apps/apple/check.sh (swift test + XCTest) before capturing
#   --push         Remove this temporary script, commit updated assets, push to current branch,
#                  and mark PR #188 ready for review (if gh CLI is authenticated)
set -euo pipefail

SKIP_CHECK=0
DO_PUSH=0
for arg in "$@"; do
  case "$arg" in
    --skip-check) SKIP_CHECK=1 ;;
    --push) DO_PUSH=1 ;;
    -h|--help)
      sed -n '2,12p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 2
      ;;
  esac
done

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

for cmd in xcodebuild xcrun node python3 git; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Missing required tool: $cmd" >&2
    exit 1
  fi
done

PATCHED=0
DERIVED_DATA="/tmp/uchiva-apple-capture-dd"
CLEANUP_FILES=()

cleanup() {
  if [[ "$PATCHED" == "1" ]]; then
    echo "Reverting temporary preview hooks in apps/apple/..."
    git -C "$ROOT" checkout -- \
      apps/apple/iPhone/APIClient.swift \
      apps/apple/iPhone/SessionStore.swift \
      apps/apple/iPhone/Dashboard.swift \
      apps/apple/Watch/WatchStore.swift \
      apps/apple/Watch/UchivaWatchApp.swift 2>/dev/null || true
  fi
  for f in "${CLEANUP_FILES[@]:-}"; do
    [[ -n "$f" ]] && rm -rf "$f"
  done
}
trap cleanup EXIT

if [[ "$SKIP_CHECK" == "0" ]]; then
  echo "==> Running ./apps/apple/check.sh (Swift tests, iPhone XCTest, watchOS build)..."
  ./apps/apple/check.sh
fi

echo "==> Selecting available (preferably paired) iPhone and Apple Watch simulators..."
SIMS="$(xcrun simctl list --json | python3 -c '
import json, sys
raw = json.load(sys.stdin)
devices_by_rt = raw["devices"]
pairs = raw.get("pairs", {})

avail = {}
for rt, devs in devices_by_rt.items():
    for d in devs:
        if d.get("isAvailable"):
            avail[d["udid"]] = (rt, d["name"], d["udid"])

# 1. Prefer an existing active/available iPhone + Apple Watch pair
paired = []
for pair in pairs.values():
    if pair.get("state") == "(unavailable)":
        continue
    p_id = pair.get("phone", {}).get("udid")
    w_id = pair.get("watch", {}).get("udid")
    if p_id in avail and w_id in avail:
        paired.append((avail[p_id], avail[w_id]))

def rank_pair(item):
    (p_rt, p_name, _), (w_rt, w_name, _) = item
    is_fold = "Fold" in p_name
    p_score = 0 if is_fold else (4 if ("16 Pro" in p_name or "17 Pro" in p_name) and "Max" not in p_name else (3 if "Pro" in p_name and "Max" not in p_name else (2 if "Pro" in p_name else 1)))
    w_score = 3 if "46mm" in w_name else (2 if "45mm" in w_name or "44mm" in w_name else 1)
    return (0 if is_fold else 1, p_score, w_score, p_rt, w_rt)

if paired:
    paired.sort(key=rank_pair, reverse=True)
    p, w = paired[0]
    print(f"{p[2]}|{p[1]}|{p[0]}|paired")
    print(f"{w[2]}|{w[1]}|{w[0]}|paired")
    sys.exit(0)

# 2. Fall back to best individual iPhone + Apple Watch
def pick(runtime_key, preferred_names, prefix):
    candidates = []
    for runtime in sorted(devices_by_rt.keys(), reverse=True):
        if runtime_key not in runtime:
            continue
        for dev in devices_by_rt[runtime]:
            if dev.get("isAvailable") and dev["name"].startswith(prefix):
                candidates.append((runtime, dev["name"], dev["udid"]))
    for pref in preferred_names:
        for rt, name, udid in candidates:
            if name == pref or pref in name:
                return f"{udid}|{name}|{rt}|unpaired"
    if candidates:
        rt, name, udid = candidates[0]
        return f"{udid}|{name}|{rt}|unpaired"
    return ""

iphone = pick(".iOS-", ["iPhone 16 Pro", "iPhone 17 Pro", "iPhone 16", "iPhone 15 Pro", "Pro"], "iPhone")
watch = pick(".watchOS-", ["Apple Watch Series 10 (46mm)", "Apple Watch Series 11 (46mm)", "46mm", "45mm", "Series 10", "Series 9"], "Apple Watch")
if not iphone:
    sys.exit("No available iPhone simulator found. Run: xcodebuild -downloadPlatform iOS")
if not watch:
    sys.exit("No available Apple Watch simulator found. Run: xcodebuild -downloadPlatform watchOS")
print(iphone)
print(watch)
')"

IPHONE_LINE="$(printf '%s\n' "$SIMS" | sed -n '1p')"
WATCH_LINE="$(printf '%s\n' "$SIMS" | sed -n '2p')"
IPHONE_ID="$(printf '%s' "$IPHONE_LINE" | cut -d'|' -f1)"
IPHONE_NAME="$(printf '%s' "$IPHONE_LINE" | cut -d'|' -f2)"
PAIR_STATE="$(printf '%s' "$IPHONE_LINE" | cut -d'|' -f4)"
WATCH_ID="$(printf '%s' "$WATCH_LINE" | cut -d'|' -f1)"
WATCH_NAME="$(printf '%s' "$WATCH_LINE" | cut -d'|' -f2)"

echo "    iPhone: $IPHONE_NAME ($IPHONE_ID) [$PAIR_STATE]"
echo "    Watch:  $WATCH_NAME ($WATCH_ID)"
if [[ "$PAIR_STATE" == "unpaired" ]]; then
  echo "    Pairing watch simulator with iPhone simulator..."
  xcrun simctl pair "$WATCH_ID" "$IPHONE_ID" || true
fi

echo "==> Injecting temporary screenshot preview hooks into apps/apple/..."
PATCHED=1
python3 - "$ROOT" <<'PY'
import pathlib, sys

root = pathlib.Path(sys.argv[1])

def replace_once(rel_path: str, old: str, new: str):
    p = root / rel_path
    text = p.read_text(encoding="utf-8")
    if old not in text:
        sys.exit(f"Could not patch {rel_path}: target snippet not found.")
    p.write_text(text.replace(old, new, 1), encoding="utf-8")

# 1. APIClient.swift: intercept data(...) and events(...) when UCHIVA_SCREENSHOT is set
replace_once(
    "apps/apple/iPhone/APIClient.swift",
    """    func data(
        _ url: URL, token: String? = nil, body: Data? = nil, contentType: String = "application/json",
        accept: String = "application/json"
    ) async throws -> Data {
        guard Self.https(url) else { throw URLError(.badURL) }""",
    """    func data(
        _ url: URL, token: String? = nil, body: Data? = nil, contentType: String = "application/json",
        accept: String = "application/json"
    ) async throws -> Data {
        if ProcessInfo.processInfo.environment["UCHIVA_SCREENSHOT"] != nil {
            return Self.screenshotFixture(for: url)
        }
        guard Self.https(url) else { throw URLError(.badURL) }""",
)

replace_once(
    "apps/apple/iPhone/APIClient.swift",
    """    func events(
        _ path: String, token: String, onEvent: @escaping @Sendable (CompetitionEvent) async -> Void
    ) async throws {
        var request = URLRequest(url: try url(path), timeoutInterval: 45)""",
    """    func events(
        _ path: String, token: String, onEvent: @escaping @Sendable (CompetitionEvent) async -> Void
    ) async throws {
        if ProcessInfo.processInfo.environment["UCHIVA_SCREENSHOT"] != nil {
            await onEvent(.ready(12))
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(60))
            }
            return
        }
        var request = URLRequest(url: try url(path), timeoutInterval: 45)""",
)

api_path = root / "apps/apple/iPhone/APIClient.swift"
api_path.write_text(
    api_path.read_text(encoding="utf-8")
    + r'''

private extension APIClient {
    static func screenshotFixture(for url: URL) -> Data {
        let mayaId = "11111111-1111-4111-8111-111111111111"
        let alexId = "22222222-2222-4222-8222-222222222222"
        let samId = "33333333-3333-4333-8333-333333333333"
        let ninaId = "44444444-4444-4444-8444-444444444444"
        let compId = "55555555-5555-4555-8555-555555555555"
        let gameId = "66666666-6666-4666-8666-666666666666"
        let actId = "77777777-7777-4777-8777-777777777777"
        let formatter = ISO8601DateFormatter()
        let createdLive = formatter.string(from: Date().addingTimeInterval(-288))
        let createdComp = "2026-12-18T14:00:00Z"
        let maya = #"{"id":"\#(mayaId)","displayName":"Maya","avatarUrl":null}"#
        let alex = #"{"id":"\#(alexId)","displayName":"Alex","avatarUrl":null}"#
        let sam = #"{"id":"\#(samId)","displayName":"Sam","avatarUrl":null}"#
        let nina = #"{"id":"\#(ninaId)","displayName":"Nina","avatarUrl":null}"#
        let comp = """
        {
          "id": "\(compId)",
          "name": "Friday Table Tennis",
          "organizer": \(maya),
          "roster": [\(maya), \(alex), \(sam), \(nina)],
          "status": "open",
          "firstServeStrategy": "alternate",
          "createdAt": "\(createdComp)",
          "revision": 12,
          "games": [
            {
              "id": "\(gameId)",
              "creatorId": "\(mayaId)",
              "target": 11,
              "status": "in_progress",
              "tied": false,
              "winnerId": null,
              "createdAt": "\(createdLive)",
              "endedAt": null,
              "rematchOfId": null,
              "createdRevision": 1,
              "competitionRevision": 12,
              "historyVersion": 14,
              "history": {
                "version": 14,
                "undo": { "targetId": "\(actId)", "label": "Point for Maya" },
                "redo": null
              },
              "dismissalRevision": null,
              "firstServerId": "\(alexId)",
              "switchHands": false,
              "scoringMode": "two-watch",
              "modeVersion": 1,
              "players": [
                { "id": "\(mayaId)", "score": 8 },
                { "id": "\(alexId)", "score": 6 }
              ]
            }
          ]
        }
        """
        let path = url.path
        let body: String
        if path == "/api/me" {
            body = #"{"player":\#(maya)}"#
        } else if path == "/api/players" {
            body = #"{"players":[\#(maya),\#(alex),\#(sam),\#(nina)]}"#
        } else if path == "/api/me/friendships" {
            body = #"{"relationships":[]}"#
        } else if path == "/api/game-invitations" {
            body = #"{"invitations":[]}"#
        } else if path == "/api/competitions" {
            body = #"{"competitions":[\#(comp)]}"#
        } else if path == "/api/competitions/\(compId)" {
            body = comp
        } else if path.hasSuffix("/watch-readiness") {
            body = #"{"bothReady":true}"#
        } else {
            body = "{}"
        }
        return Data(body.utf8)
    }
}
''',
    encoding="utf-8",
)

# 2. SessionStore.swift: provide in-memory session when UCHIVA_SCREENSHOT is set
replace_once(
    "apps/apple/iPhone/SessionStore.swift",
    """    static func configured() -> SessionStore? {
        guard let value = Bundle.main.object(forInfoDictionaryKey: "UchivaAPIOrigin") as? String,
              let origin = URL(string: value), APIClient.https(origin), origin.path.isEmpty, origin.query == nil
        else { return nil }
        return SessionStore(api: APIClient(origin: origin), credentials: KeychainCredentials(origin: origin))
    }""",
    """    private final class ScreenshotCredentials: CredentialStore {
        private var current: StoredSession? = StoredSession(
            scope: UUID(),
            access: AccessCredential(token: "preview", expiresAt: Date().timeIntervalSince1970 + 86_400),
            refresh: "preview",
            player: Player(id: "11111111-1111-4111-8111-111111111111", displayName: "Maya", avatarUrl: nil)
        )
        func load() throws -> StoredSession? { current }
        func save(_ credential: StoredSession) throws { current = credential }
        func clear() throws { current = nil }
    }

    static func configured() -> SessionStore? {
        guard let value = Bundle.main.object(forInfoDictionaryKey: "UchivaAPIOrigin") as? String,
              let origin = URL(string: value), APIClient.https(origin), origin.path.isEmpty, origin.query == nil
        else { return nil }
        if ProcessInfo.processInfo.environment["UCHIVA_SCREENSHOT"] != nil {
            return SessionStore(api: APIClient(origin: origin), credentials: ScreenshotCredentials())
        }
        return SessionStore(api: APIClient(origin: origin), credentials: KeychainCredentials(origin: origin))
    }""",
)

# 3. Dashboard.swift: navigate straight to live scoreboard when UCHIVA_SCREENSHOT=scoreboard
replace_once(
    "apps/apple/iPhone/Dashboard.swift",
    """        .task(id: scenePhase) {
            if scenePhase == .active { await competitions.pollInvitations() }
        }""",
    """        .task(id: scenePhase) {
            if scenePhase == .active { await competitions.pollInvitations() }
        }
        .task {
            guard ProcessInfo.processInfo.environment["UCHIVA_SCREENSHOT"] == "scoreboard" else { return }
            let compId = "55555555-5555-4555-8555-555555555555"
            let gameId = "66666666-6666-4666-8666-666666666666"
            _ = try? await competitions.refresh(compId)
            competitionsPath = [
                .competition(compId),
                .game(GameReference(competitionId: compId, gameId: gameId), history: false),
            ]
        }""",
)

# 4. WatchStore.swift & UchivaWatchApp.swift: load preview WatchSnapshot when UCHIVA_SCREENSHOT is set
replace_once(
    "apps/apple/Watch/WatchStore.swift",
    """    func run() async {
        active = true""",
    """    func loadScreenshotPreview() {
        let mayaId = "11111111-1111-4111-8111-111111111111"
        let alexId = "22222222-2222-4222-8222-222222222222"
        let compId = "55555555-5555-4555-8555-555555555555"
        let gameId = "66666666-6666-4666-8666-666666666666"
        let actId = "77777777-7777-4777-8777-777777777777"
        let json = \"\"\"
        {
          "game": { "accountId": "\\(mayaId)", "competitionId": "\\(compId)", "gameId": "\\(gameId)" },
          "revision": 14,
          "competitionOpen": true,
          "target": 11,
          "players": [
            { "id": "\\(mayaId)", "name": "Maya", "score": 8 },
            { "id": "\\(alexId)", "name": "Alex", "score": 6 }
          ],
          "result": null,
          "organizerId": "\\(mayaId)",
          "canScore": true,
          "canTakeOver": false,
          "recentActionIds": [],
          "historyVersion": 14,
          "undo": { "targetId": "\\(actId)", "label": "Point for Maya", "playerId": "\\(mayaId)" },
          "redo": null,
          "dismissalRevision": null,
          "canFinish": false,
          "canRematch": false,
          "rematch": null,
          "firstServerId": "\\(alexId)",
          "scoringMode": "two-watch",
          "modeVersion": 1,
          "canChangeScoringMode": true,
          "canAbandon": true,
          "winnerId": null
        }
        \"\"\"
        if let snap = try? JSONDecoder().decode(WatchSnapshot.self, from: Data(json.utf8)) {
            outbox.account = WatchAccount(scope: UUID(), playerId: mayaId)
            outbox.selected = snap.game.reference
            snapshot = snap
            status = nil
            active = true
        }
    }

    func run() async {
        if ProcessInfo.processInfo.environment["UCHIVA_SCREENSHOT"] != nil {
            loadScreenshotPreview()
            return
        }
        active = true""",
)

replace_once(
    "apps/apple/Watch/UchivaWatchApp.swift",
    """    var body: some Scene {
        WindowGroup {
            WatchRoot(store: store)
        }
    }""",
    """    init() {
        let initial = WatchStore()
        if ProcessInfo.processInfo.environment["UCHIVA_SCREENSHOT"] != nil {
            initial.loadScreenshotPreview()
        }
        _store = State(initialValue: initial)
    }

    var body: some Scene {
        WindowGroup {
            WatchRoot(store: store)
        }
    }""",
)
PY

echo "==> Building ad-hoc signed iPhone and Apple Watch simulator apps..."
rm -rf "$DERIVED_DATA"
CLEANUP_FILES+=("$DERIVED_DATA")

# Apple Silicon simulators require ad-hoc signing (CODE_SIGN_IDENTITY="-");
# CODE_SIGNING_ALLOWED=NO leaves binaries unsigned and causes simctl launch EINVAL (code 22).
xcodebuild -project apps/apple/Uchiva.xcodeproj -scheme Uchiva \
  -destination "platform=iOS Simulator,id=$IPHONE_ID" \
  -derivedDataPath "$DERIVED_DATA" \
  CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY="-" DEVELOPMENT_TEAM="" PROVISIONING_PROFILE_SPECIFIER="" \
  build

xcodebuild -project apps/apple/Uchiva.xcodeproj -scheme UchivaWatch \
  -destination "platform=watchOS Simulator,id=$WATCH_ID" \
  -derivedDataPath "$DERIVED_DATA" \
  CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY="-" DEVELOPMENT_TEAM="" PROVISIONING_PROFILE_SPECIFIER="" \
  build

IPHONE_APP="$DERIVED_DATA/Build/Products/Debug-iphonesimulator/Uchiva.app"
WATCH_APP="$DERIVED_DATA/Build/Products/Debug-watchsimulator/UchivaWatch.app"
IPHONE_BUNDLE="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$IPHONE_APP/Info.plist")"
WATCH_BUNDLE="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$WATCH_APP/Info.plist")"

echo "==> Booting simulators ($IPHONE_BUNDLE & $WATCH_BUNDLE)..."
xcrun simctl boot "$IPHONE_ID" 2>/dev/null || true
xcrun simctl boot "$WATCH_ID" 2>/dev/null || true
xcrun simctl bootstatus "$IPHONE_ID" -b
xcrun simctl bootstatus "$WATCH_ID" -b

capture_sim() {
  local udid="$1" out="$2"
  if ! xcrun simctl io "$udid" screenshot "$out" 2>/dev/null; then
    xcrun simctl io "$udid" screenshot --display=internal "$out" 2>/dev/null ||
      xcrun simctl io "$udid" screenshot --display=1 "$out"
  fi
}

# Capture iPhone (Light Mode, clean 14:00 status bar)
echo "==> Capturing iPhone screenshot..."
xcrun simctl ui "$IPHONE_ID" appearance light || true
xcrun simctl status_bar "$IPHONE_ID" override \
  --time "2026-12-25T14:00:00+00:00" \
  --dataNetwork wifi --wifiMode active --wifiBars 3 \
  --cellularMode active --cellularBars 4 \
  --batteryState charged --batteryLevel 100 || true
xcrun simctl install "$IPHONE_ID" "$IPHONE_APP"
xcrun simctl terminate "$IPHONE_ID" "$IPHONE_BUNDLE" 2>/dev/null || true
SIMCTL_CHILD_UCHIVA_SCREENSHOT=scoreboard xcrun simctl launch "$IPHONE_ID" "$IPHONE_BUNDLE" >/dev/null
sleep 4
capture_sim "$IPHONE_ID" apps/web/src/pages/about/assets/iphone-scoreboard.png
xcrun simctl status_bar "$IPHONE_ID" clear || true
echo "Captured apps/web/src/pages/about/assets/iphone-scoreboard.png ($(file -b apps/web/src/pages/about/assets/iphone-scoreboard.png))"

# Capture Apple Watch
echo "==> Capturing Apple Watch screenshot..."
xcrun simctl install "$WATCH_ID" "$WATCH_APP"
xcrun simctl terminate "$WATCH_ID" "$WATCH_BUNDLE" 2>/dev/null || true
SIMCTL_CHILD_UCHIVA_SCREENSHOT=scoreboard xcrun simctl launch "$WATCH_ID" "$WATCH_BUNDLE" >/dev/null
sleep 4
capture_sim "$WATCH_ID" apps/web/src/pages/about/assets/apple-watch-scoreboard.png
echo "Captured apps/web/src/pages/about/assets/apple-watch-scoreboard.png ($(file -b apps/web/src/pages/about/assets/apple-watch-scoreboard.png))"

# Revert temporary hooks immediately before framing/committing
cleanup
PATCHED=0

echo "==> Compositing framed-apple-devices.png (1640x1160)..."
node --input-type=module - "$ROOT" <<'NODE'
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync, inflateSync } from "node:zlib";

const root = process.argv[2];
const assets = join(root, "apps/web/src/pages/about/assets");
const chromeCandidates = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
].filter(Boolean);
const chromePath = chromeCandidates.find((p) => existsSync(p));
if (!chromePath) {
  console.error("Chrome/Chromium not found. Set CHROME_PATH or install Google Chrome.");
  process.exit(1);
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (b) => {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const mkChunk = (type, data) => {
  const tb = Buffer.from(type, "ascii");
  const lb = Buffer.alloc(4); lb.writeUInt32BE(data.length, 0);
  const cb = Buffer.alloc(4); cb.writeUInt32BE(crc32(Buffer.concat([tb, data])), 0);
  return Buffer.concat([lb, tb, data, cb]);
};
function toRgbPng(buf) {
  let off = 8, w = 0, h = 0, ct = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; }
    else if (type === "IDAT") idat.push(data);
    off += 12 + len;
  }
  const bpp = ct === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * bpp, dec = Buffer.alloc(h * stride);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let i = 0; i < stride; i++) {
      const x = raw[src + i], a = i >= bpp ? dec[dst + i - bpp] : 0;
      const b = y > 0 ? dec[dst - stride + i] : 0, c = y > 0 && i >= bpp ? dec[dst - stride + i - bpp] : 0;
      dec[dst + i] = (f === 0 ? x : f === 1 ? x + a : f === 2 ? x + b : f === 3 ? x + ((a + b) >> 1) : x + paeth(a, b, c)) & 255;
    }
  }
  const rgb = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    const rowOff = y * (1 + w * 3);
    rgb[rowOff] = 0;
    for (let x = 0; x < w; x++) {
      const si = (y * w + x) * bpp, di = rowOff + 1 + x * 3;
      if (bpp === 4) {
        const a = dec[si + 3] / 255;
        rgb[di] = Math.round(dec[si] * a + 244 * (1 - a));
        rgb[di + 1] = Math.round(dec[si + 1] * a + 247 * (1 - a));
        rgb[di + 2] = Math.round(dec[si + 2] * a + 252 * (1 - a));
      } else {
        rgb[di] = dec[si]; rgb[di + 1] = dec[si + 1]; rgb[di + 2] = dec[si + 2];
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    mkChunk("IHDR", ihdr),
    mkChunk("IDAT", deflateSync(rgb, { level: 9 })),
    mkChunk("IEND", Buffer.alloc(0)),
  ]);
}

const dataUri = (p) => `data:image/png;base64,${readFileSync(p).toString("base64")}`;
const baseUri = dataUri(join(assets, "framed-apple-devices.png"));
const phoneUri = dataUri(join(assets, "iphone-scoreboard.png"));
const watchUri = dataUri(join(assets, "apple-watch-scoreboard.png"));

const cdpPort = 9450 + Math.floor(Math.random() * 250);
const chrome = spawn(
  chromePath,
  [
    "--headless=new",
    "--no-sandbox",
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=/tmp/chrome-apple-frame-${process.pid}`,
    "--disable-gpu",
    "about:blank",
  ],
  { stdio: "ignore" },
);
process.on("exit", () => { try { chrome.kill("SIGKILL"); } catch {} });

let wsUrl;
for (let i = 0; i < 40; i++) {
  try {
    const targets = await (await fetch(`http://127.0.0.1:${cdpPort}/json`)).json();
    const page = targets.find((t) => t.type === "page");
    if (page?.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
  } catch {}
  await new Promise((r) => setTimeout(r, 150));
}
if (!wsUrl) throw new Error("Failed to connect to headless Chrome CDP");

const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.addEventListener("open", res, { once: true }); ws.addEventListener("error", rej, { once: true }); });
let id = 1;
const pending = new Map();
ws.addEventListener("message", (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? rej(new Error(m.error.message)) : res(m.result);
  }
});
const send = (method, params = {}) => new Promise((res, rej) => {
  const mid = id++;
  pending.set(mid, { res, rej });
  ws.send(JSON.stringify({ id: mid, method, params }));
});

await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1640, height: 1160, deviceScaleFactor: 1, mobile: false });

const html = `<!doctype html><html><body style="margin:0;padding:0;overflow:hidden;background:#f4f7fc;">
  <canvas id="c" width="1640" height="1160" style="display:block;width:1640px;height:1160px;"></canvas>
  <script>
    const load = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
    window.__render = async () => {
      const ctx = document.getElementById("c").getContext("2d");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      const [base, phone, watch] = await Promise.all([
        load(${JSON.stringify(baseUri)}),
        load(${JSON.stringify(phoneUri)}),
        load(${JSON.stringify(watchUri)}),
      ]);
      ctx.drawImage(base, 0, 0, 1640, 1160);

      // iPhone screen (310, 76, 464x1008, r=56) + Dynamic Island pill (474, 93, 135x40)
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(310, 76, 464, 1008, 56);
      ctx.clip();
      ctx.drawImage(phone, 310, 76, 464, 1008);
      ctx.fillStyle = "#080b10";
      ctx.beginPath();
      ctx.roundRect(474, 93, 135, 40, 20);
      ctx.fill();
      ctx.restore();

      // Apple Watch screen (973, 403, 330x398, r=68)
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(973, 403, 330, 398, 68);
      ctx.clip();
      ctx.drawImage(watch, 973, 403, 330, 398);
      ctx.restore();
      return true;
    };
  </script>
</body></html>`;

const tmpHtml = `/tmp/uchiva-apple-frame-${process.pid}.html`;
writeFileSync(tmpHtml, html);
await send("Page.navigate", { url: `file://${tmpHtml}` });
await new Promise((r) => setTimeout(r, 200));
await send("Runtime.evaluate", { expression: "window.__render()", awaitPromise: true });
await new Promise((r) => setTimeout(r, 150));
const { data } = await send("Page.captureScreenshot", { format: "png" });
writeFileSync(join(assets, "framed-apple-devices.png"), toRgbPng(Buffer.from(data, "base64")));
ws.close();
chrome.kill();
process.exit(0);
NODE
echo "Refreshed apps/web/src/pages/about/assets/framed-apple-devices.png"

echo "==> Regenerating App Store & Google Play visual packs..."
node design/uchiva/store-visuals.mjs

echo "==> Verifying /about production build..."
npm run build:about -w @uchiva/web

if [[ "$DO_PUSH" == "1" ]]; then
  echo "==> Removing temporary script, committing, and pushing..."
  git rm -f scripts/capture-apple-screenshots.sh
  git add \
    apps/web/src/pages/about/assets/iphone-scoreboard.png \
    apps/web/src/pages/about/assets/apple-watch-scoreboard.png \
    apps/web/src/pages/about/assets/framed-apple-devices.png \
    docs/release/assets/
  git commit -m "chore(showcase): add iPhone and Apple Watch screenshots and refresh App Store assets"
  git push
  if command -v gh >/dev/null 2>&1; then
    gh pr ready 188 || true
  fi
  echo "Done! PR #188 updated and pushed."
else
  echo ""
  echo "Done! Inspect the refreshed screenshots:"
  echo "  open apps/web/src/pages/about/assets/iphone-scoreboard.png"
  echo "  open apps/web/src/pages/about/assets/apple-watch-scoreboard.png"
  echo "  open apps/web/src/pages/about/assets/framed-apple-devices.png"
  echo ""
  echo "When happy, remove this temporary script, commit, and push:"
  echo "  git rm scripts/capture-apple-screenshots.sh && git add apps/web/src/pages/about/assets/ docs/release/assets/ && git commit -m 'chore(showcase): add iPhone and Apple Watch screenshots and refresh App Store assets' && git push && gh pr ready 188"
fi
