import { execFileSync, spawn } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync, inflateSync } from "node:zlib";

const root = fileURLToPath(new URL("../../", import.meta.url));
const designDir = fileURLToPath(new URL("./", import.meta.url));
const { colors, playerTints } = JSON.parse(
  readFileSync(join(designDir, "tokens.json"), "utf8"),
);

const aboutAssetsDir = join(root, "apps/web/src/pages/about/assets");
const rawPlayDir = join(root, "apps/web/src/pages/about/public/google-play");
const outBase = join(root, "docs/release/assets");

const dataUri = (filePath, mime) =>
  `data:${mime};base64,${readFileSync(filePath).toString("base64")}`;

const ASSETS = {
  background: dataUri(join(designDir, "store-background.jpg"), "image/jpeg"),
  glyph: dataUri(join(designDir, "glyph.svg"), "image/svg+xml"),
  iphoneScoreboard: dataUri(
    join(aboutAssetsDir, "iphone-scoreboard.png"),
    "image/png",
  ),
  iphoneProfile: dataUri(
    join(aboutAssetsDir, "iphone-profile.png"),
    "image/png",
  ),
  appleWatchScoreboard: dataUri(
    join(aboutAssetsDir, "apple-watch-scoreboard.png"),
    "image/png",
  ),
  androidScoreboard: dataUri(
    join(rawPlayDir, "phone-scoreboard.png"),
    "image/png",
  ),
  androidCompetition: dataUri(
    join(rawPlayDir, "phone-competition.png"),
    "image/png",
  ),
  androidStats: dataUri(join(rawPlayDir, "phone-stats.png"), "image/png"),
  androidProfile: dataUri(join(rawPlayDir, "phone-profile.png"), "image/png"),
  androidProgression: dataUri(
    join(rawPlayDir, "phone-game-progression.png"),
    "image/png",
  ),
  wearScoreboard: dataUri(join(rawPlayDir, "wear-scoreboard.png"), "image/png"),
  wearRematch: dataUri(join(rawPlayDir, "wear-rematch.png"), "image/png"),
};

// Exact paddle & ball geometry from design/uchiva/brand.mjs.
const PADDLE_PATH =
  "M52 17C61.352 17 69.15 21.47 73.695 28.351C57.548 38.334 39.684 45.642 26.245 46.9C26.082 45.642 26 44.342 26 43C26 28.5 37 17 52 17Z M76.739 34.737C77.561 37.326 78 40.103 78 43C78 54.5 72 63 60 67L62 83Q62.4 87 58.2 87H45.8Q41.6 87 42 83L44 67C36.297 64.432 31.067 60.011 28.308 54.131C43.198 52.135 60.119 45.418 76.739 34.737Z";
const BALL_PATH = "M92.6 21 A6.6 6.6 0 1 1 79.4 21 A6.6 6.6 0 1 1 92.6 21Z";

// ---------------------------------------------------------------------------
// Pure-Node PNG color-type conversion (guarantees exact 24-bit RGB or 32-bit RGBA)
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePngToRgba(buffer) {
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];

  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "IDAT") {
      idatChunks.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }

  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(
      `Unsupported PNG format (bitDepth=${bitDepth}, colorType=${colorType})`,
    );
  }

  const raw = inflateSync(Buffer.concat(idatChunks));
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const recon = Buffer.alloc(height * stride);

  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const val = raw[srcRow + x];
      const a = x >= bpp ? recon[dstRow + x - bpp] : 0;
      const b = y > 0 ? recon[dstRow - stride + x] : 0;
      const c = x >= bpp && y > 0 ? recon[dstRow - stride + x - bpp] : 0;
      let out = val;
      if (filter === 1) out = (val + a) & 0xff;
      else if (filter === 2) out = (val + b) & 0xff;
      else if (filter === 3) out = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) out = (val + paeth(a, b, c)) & 0xff;
      recon[dstRow + x] = out;
    }
  }

  const rgba = Buffer.alloc(width * height * 4);
  if (colorType === 6) {
    recon.copy(rgba);
  } else {
    for (let i = 0, j = 0; i < recon.length; i += 3, j += 4) {
      rgba[j] = recon[i];
      rgba[j + 1] = recon[i + 1];
      rgba[j + 2] = recon[i + 2];
      rgba[j + 3] = 255;
    }
  }
  return { width, height, rgba };
}

function encodePng(width, height, rgba, { withAlpha, matte = [21, 36, 62] }) {
  const bpp = withAlpha ? 4 : 3;
  const stride = width * bpp;
  const raw = Buffer.alloc(height * (stride + 1));

  for (let y = 0; y < height; y += 1) {
    const dstRow = y * (stride + 1);
    raw[dstRow] = 0; // Filter: None
    for (let x = 0; x < width; x += 1) {
      const si = (y * width + x) * 4;
      const di = dstRow + 1 + x * bpp;
      const a = rgba[si + 3];
      if (withAlpha) {
        raw[di] = rgba[si];
        raw[di + 1] = rgba[si + 1];
        raw[di + 2] = rgba[si + 2];
        raw[di + 3] = a;
      } else if (a === 255) {
        raw[di] = rgba[si];
        raw[di + 1] = rgba[si + 1];
        raw[di + 2] = rgba[si + 2];
      } else {
        const af = a / 255;
        raw[di] = Math.round(rgba[si] * af + matte[0] * (1 - af));
        raw[di + 1] = Math.round(rgba[si + 1] * af + matte[1] * (1 - af));
        raw[di + 2] = Math.round(rgba[si + 2] * af + matte[2] * (1 - af));
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = withAlpha ? 6 : 2; // RGBA or RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makePngChunk("IHDR", ihdr),
    makePngChunk("IDAT", compressed),
    makePngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function writeNormalizedPng(outPath, pngBuffer, options = {}) {
  const { width, height, rgba } = decodePngToRgba(pngBuffer);
  const normalized = encodePng(width, height, rgba, {
    withAlpha: options.withAlpha ?? false,
    matte: options.matte ?? [21, 36, 62],
  });
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, normalized);
  return { width, height, bytes: normalized.length };
}

function writeJpegFromPng(pngPath, jpgPath) {
  mkdirSync(dirname(jpgPath), { recursive: true });
  try {
    execFileSync("cjpeg", ["-quality", "95", "-outfile", jpgPath, pngPath], {
      stdio: "pipe",
    });
    return;
  } catch {
    // Fallback to macOS sips when libjpeg-turbo is unavailable.
  }
  execFileSync(
    "sips",
    [
      "-s",
      "format",
      "jpeg",
      "-s",
      "formatOptions",
      "95",
      pngPath,
      "--out",
      jpgPath,
    ],
    { stdio: "pipe" },
  );
}

// ---------------------------------------------------------------------------
// Headless Chrome CDP Renderer (fast single browser session)
// ---------------------------------------------------------------------------

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_BIN,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(
    "No Chrome/Chromium binary found. Set CHROME_BIN to your browser executable.",
  );
}

async function launchCdpRenderer() {
  const chromeBin = findChromeBinary();
  const profileDir = mkdtempSync(join(tmpdir(), "uchiva-store-chrome-"));

  const child = spawn(
    chromeBin,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-background-networking",
      "--disable-sync",
      "--metrics-recording-only",
      "--hide-scrollbars",
      "--remote-debugging-port=0",
      `--user-data-dir=${profileDir}`,
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );

  const wsUrl = await new Promise((resolve, reject) => {
    let stderr = "";
    const timer = setTimeout(
      () => reject(new Error(`Timed out starting Chrome:\n${stderr}`)),
      20_000,
    );
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
      const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (${code}):\n${stderr}`));
    });
  });

  const baseHttp = wsUrl
    .replace(/^ws:/, "http:")
    .replace(/\/devtools\/.*$/, "");
  const targets = await fetch(`${baseHttp}/json/list`).then((r) => r.json());
  const pageTarget = targets.find((t) => t.type === "page") ?? targets[0];
  if (!pageTarget?.webSocketDebuggerUrl) {
    throw new Error("Could not find Chrome page target for CDP.");
  }

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  await send("Page.enable");
  await send("Runtime.enable");
  const { frameTree } = await send("Page.getFrameTree");
  const frameId = frameTree.frame.id;

  return {
    async render(html, width, height) {
      await send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await send("Page.setDocumentContent", { frameId, html });
      const check = await send("Runtime.evaluate", {
        awaitPromise: true,
        returnByValue: true,
        expression: `(async () => {
          if (document.fonts && document.fonts.ready) {
            await document.fonts.ready;
          }
          const imgs = Array.from(document.querySelectorAll("img"));
          await Promise.all(imgs.map((img) => img.complete ? Promise.resolve() : new Promise((res) => {
            img.addEventListener("load", res, { once: true });
            img.addEventListener("error", res, { once: true });
          })));
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const broken = imgs.filter((i) => !i.complete || i.naturalWidth === 0).length;
          const overflowX = document.documentElement.scrollWidth > ${width};
          const overflowY = document.documentElement.scrollHeight > ${height};
          const copyEl = document.querySelector(".copy");
          const stageEl = document.querySelector(".stage-single, .stage-dual");
          const copyBottom = copyEl ? copyEl.getBoundingClientRect().bottom : 0;
          const stageTop = stageEl ? stageEl.getBoundingClientRect().top : ${height};
          const overlap = copyEl && stageEl ? copyBottom + 24 > stageTop : false;
          return { broken, overflowX, overflowY, overlap, copyBottom, stageTop, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight };
        })()`,
      });
      const stats = check.result.value;
      if (stats.broken > 0) {
        throw new Error(
          `Broken image(s) detected during render (${stats.broken})`,
        );
      }
      if (stats.overflowX || stats.overflowY) {
        throw new Error(
          `Layout overflow detected: document ${stats.sw}x${stats.sh} exceeds ${width}x${height}`,
        );
      }
      if (stats.overlap) {
        throw new Error(
          `Copy overlaps device stage: copyBottom=${stats.copyBottom}, stageTop=${stats.stageTop}`,
        );
      }
      const { data } = await send("Page.captureScreenshot", {
        format: "png",
        clip: { x: 0, y: 0, width, height, scale: 1 },
      });
      return Buffer.from(data, "base64");
    },
    async close() {
      try {
        ws.close();
      } catch {
        // ignore
      }
      child.kill("SIGKILL");
      try {
        rmSync(profileDir, {
          recursive: true,
          force: true,
          maxRetries: 5,
          retryDelay: 100,
        });
      } catch {
        // ignore Chrome teardown race
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Authentic Native UI HTML Templates (iOS 18 SwiftUI & watchOS 11)
// Mirrors apps/apple/iPhone/* and apps/apple/Watch/* with UchivaTokens.
// ---------------------------------------------------------------------------

const IOS_STATUS_BAR = `
  <div class="ios-status">
    <span class="ios-time">14:00</span>
    <div class="ios-island"></div>
    <div class="ios-indicators">
      <svg width="54" height="36" viewBox="0 0 18 12" fill="none">
        <rect x="0.5" y="7.5" width="3" height="4.5" rx="0.8" fill="#17243b"/>
        <rect x="5" y="5.5" width="3" height="6.5" rx="0.8" fill="#17243b"/>
        <rect x="9.5" y="3" width="3" height="9" rx="0.8" fill="#17243b"/>
        <rect x="14" y="0.5" width="3" height="11.5" rx="0.8" fill="#17243b"/>
      </svg>
      <svg width="48" height="36" viewBox="0 0 16 12" fill="none">
        <path d="M8 9.7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Z" fill="#17243b"/>
        <path d="M4.6 7.5a4.8 4.8 0 0 1 6.8 0" stroke="#17243b" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M1.8 4.6a8.8 8.8 0 0 1 12.4 0" stroke="#17243b" stroke-width="1.6" stroke-linecap="round"/>
      </svg>
      <svg width="82" height="38" viewBox="0 0 27 13" fill="none">
        <rect x="0.75" y="0.75" width="22.5" height="11.5" rx="3.2" stroke="#17243b" stroke-opacity="0.38" stroke-width="1.2"/>
        <rect x="2.4" y="2.4" width="19.2" height="8.2" rx="1.8" fill="#17243b"/>
        <path d="M24.8 4.4v4.2a1.8 1.8 0 0 0 0-4.2Z" fill="#17243b" fill-opacity="0.45"/>
      </svg>
    </div>
  </div>
`;

const IOS_BASE_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1206px;
    height: 2622px;
    overflow: hidden;
    background: ${colors.panel};
    color: ${colors.text};
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Helvetica Neue", sans-serif;
    -webkit-font-smoothing: antialiased;
    font-variant-numeric: tabular-nums;
  }
  .ios-status {
    height: 162px;
    padding: 46px 76px 0 88px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    position: relative;
  }
  .ios-time {
    font-size: 48px;
    font-weight: 600;
    letter-spacing: -0.02em;
    color: ${colors.text};
  }
  .ios-island {
    position: absolute;
    left: 50%;
    top: 34px;
    transform: translateX(-50%);
    width: 376px;
    height: 108px;
    border-radius: 56px;
    background: #000000;
  }
  .ios-indicators {
    display: flex;
    align-items: center;
    gap: 18px;
  }
  .ios-navbar {
    height: 126px;
    padding: 0 48px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1px solid rgba(215, 224, 238, 0.85);
    background: ${colors.panel};
  }
  .ios-navbar.large-head {
    height: auto;
    padding: 12px 48px 26px;
    flex-direction: column;
    align-items: stretch;
    gap: 14px;
    border-bottom: none;
  }
  .ios-nav-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 76px;
  }
  .ios-large-title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
  }
  .ios-large-title {
    font-size: 86px;
    font-weight: 700;
    letter-spacing: -0.025em;
    line-height: 1.08;
    color: ${colors.text};
  }
  .ios-back {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 50px;
    font-weight: 400;
    color: ${colors.action};
  }
  .ios-nav-title {
    font-size: 50px;
    font-weight: 600;
    color: ${colors.text};
    letter-spacing: -0.015em;
  }
  .ios-nav-spacer {
    width: 140px;
    display: flex;
    justify-content: flex-end;
  }
  .ios-body {
    padding: 26px 48px 0;
    display: flex;
    flex-direction: column;
    gap: 44px;
  }
  .ios-section-label {
    font-size: 36px;
    font-weight: 500;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    color: ${colors.mutedText};
    padding: 0 42px 18px;
  }
  .ios-group {
    background: ${colors.card};
    border-radius: 36px;
    overflow: hidden;
  }
  .ios-row {
    padding: 34px 46px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
    position: relative;
  }
  .ios-row + .ios-row::before {
    content: "";
    position: absolute;
    left: 46px;
    right: 0;
    top: 0;
    height: 1.5px;
    background: #e5ebf4;
  }
  .ios-pill {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 10px 24px;
    border-radius: 999px;
    font-size: 36px;
    font-weight: 600;
  }
  .ios-pill-live { background: ${colors.live}; color: ${colors.liveText}; }
  .ios-pill-open { background: ${colors.open}; color: ${colors.openText}; }
  .ios-pill-finished { background: ${colors.finished}; color: ${colors.finishedText}; }
  .ios-pill-loss { background: ${colors.abandoned}; color: ${colors.abandonedText}; }
  .ios-avatar {
    width: 92px;
    height: 92px;
    border-radius: 999px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 38px;
    font-weight: 700;
    flex-shrink: 0;
  }
  .ios-tabbar {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 246px;
    background: rgba(248, 250, 254, 0.96);
    border-top: 1.5px solid ${colors.border};
    display: flex;
    justify-content: space-around;
    align-items: flex-start;
    padding-top: 28px;
  }
  .ios-tab {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    font-size: 31px;
    font-weight: 500;
    color: ${colors.mutedText};
  }
  .ios-tab.active { color: ${colors.action}; font-weight: 600; }
  .ios-home {
    position: absolute;
    left: 50%;
    bottom: 24px;
    transform: translateX(-50%);
    width: 428px;
    height: 15px;
    border-radius: 999px;
    background: #17243b;
  }
  .chevron {
    width: 24px;
    height: 40px;
    flex-shrink: 0;
  }
`;

const CHEVRON_SVG = `<svg class="chevron" viewBox="0 0 10 18" fill="none"><path d="M1.5 1.5L8.5 9L1.5 16.5" stroke="#9aa7bc" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function renderIosCompetitionHtml() {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  ${IOS_BASE_CSS}
  .comp-live-row {
    padding: 38px 46px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .comp-players {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .comp-names {
    display: flex;
    align-items: center;
    gap: 20px;
    font-size: 50px;
    font-weight: 600;
  }
  .comp-avatars {
    display: flex;
    align-items: center;
  }
  .comp-avatars .ios-avatar:last-child {
    margin-left: -24px;
    border: 5px solid ${colors.card};
  }
  .comp-meta {
    display: flex;
    align-items: center;
    gap: 20px;
    font-size: 40px;
    color: ${colors.mutedText};
  }
  .comp-score {
    display: flex;
    align-items: center;
    gap: 26px;
    font-family: ui-rounded, "SF Pro Rounded", -apple-system, sans-serif;
    font-size: 62px;
    font-weight: 700;
    color: ${colors.text};
  }
  .row-title { font-size: 48px; font-weight: 500; color: ${colors.text}; }
  .row-sub { font-size: 38px; color: ${colors.mutedText}; margin-top: 6px; }
  .row-value { font-size: 46px; color: ${colors.mutedText}; }
  .start-btn {
    display: flex;
    align-items: center;
    gap: 22px;
    font-size: 48px;
    font-weight: 600;
    color: ${colors.action};
  }
  .roster-left { display: flex; align-items: center; gap: 28px; }
  .org-badge {
    font-size: 33px;
    font-weight: 600;
    padding: 6px 18px;
    border-radius: 999px;
    background: ${colors.secondary};
    color: ${colors.mutedText};
    margin-left: 14px;
  }
  .hist-right { display: flex; align-items: center; gap: 24px; }
  .hist-score { font-size: 46px; font-weight: 600; color: ${colors.text}; }
</style></head>
<body>
  ${IOS_STATUS_BAR}
  <div class="ios-navbar large-head">
    <div class="ios-nav-top">
      <div class="ios-back">
        <svg width="32" height="54" viewBox="0 0 12 21" fill="none"><path d="M10.5 1.5L1.5 10.5L10.5 19.5" stroke="${colors.action}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
        <span>Competitions</span>
      </div>
      <span class="ios-pill ios-pill-open">Open</span>
    </div>
    <div class="ios-large-title-row">
      <div class="ios-large-title">Friday Table Tennis</div>
    </div>
  </div>

  <div class="ios-body">
    <div>
      <div class="ios-section-label">Live games</div>
      <div class="ios-group">
        <div class="comp-live-row">
          <div class="comp-players">
            <div class="comp-names">
              <div class="comp-avatars">
                <div class="ios-avatar" style="background:${playerTints[0]};color:${colors.action};">M</div>
                <div class="ios-avatar" style="background:${playerTints[1]};color:${colors.chartSecond};">A</div>
              </div>
              <span>Maya vs Alex</span>
            </div>
            <div class="comp-meta">
              <span class="ios-pill ios-pill-live">Live</span>
              <span>First to 11 · Two-watch</span>
            </div>
          </div>
          <div class="comp-score">
            <span>8 – 6</span>
            ${CHEVRON_SVG}
          </div>
        </div>
      </div>
    </div>

    <div class="ios-group">
      <div class="ios-row">
        <span class="row-title">First serve</span>
        <span class="row-value">Alternate</span>
      </div>
      <div class="ios-row">
        <div class="start-btn">
          <svg width="50" height="50" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10.5" fill="${colors.action}"/><path d="M12 7.5V16.5M7.5 12H16.5" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/></svg>
          <span>Start game</span>
        </div>
        ${CHEVRON_SVG}
      </div>
    </div>

    <div>
      <div class="ios-section-label">Roster</div>
      <div class="ios-group">
        <div class="ios-row">
          <div class="roster-left">
            <div class="ios-avatar" style="background:${playerTints[0]};color:${colors.action};">M</div>
            <span class="row-title">Maya<span class="org-badge">Organizer</span></span>
          </div>
          <span class="row-value">17 wins</span>
        </div>
        <div class="ios-row">
          <div class="roster-left">
            <div class="ios-avatar" style="background:${playerTints[1]};color:${colors.chartSecond};">A</div>
            <span class="row-title">Alex</span>
          </div>
          <span class="row-value">11 wins</span>
        </div>
        <div class="ios-row">
          <div class="roster-left">
            <div class="ios-avatar" style="background:${playerTints[2]};color:#5f377f;">S</div>
            <span class="row-title">Sam</span>
          </div>
          <span class="row-value">6 wins</span>
        </div>
        <div class="ios-row">
          <div class="roster-left">
            <div class="ios-avatar" style="background:${playerTints[3]};color:${colors.openText};">N</div>
            <span class="row-title">Nina</span>
          </div>
          <span class="row-value">4 wins</span>
        </div>
      </div>
    </div>

    <div>
      <div class="ios-section-label">Game history</div>
      <div class="ios-group">
        <div class="ios-row">
          <div>
            <div class="row-title">Maya vs Alex</div>
            <div class="row-sub">Maya won · Dec 18, 2026</div>
          </div>
          <div class="hist-right">
            <span class="hist-score">11 – 8</span>
            ${CHEVRON_SVG}
          </div>
        </div>
        <div class="ios-row">
          <div>
            <div class="row-title">Maya vs Alex</div>
            <div class="row-sub">Maya won · Dec 17, 2026</div>
          </div>
          <div class="hist-right">
            <span class="hist-score">11 – 6</span>
            ${CHEVRON_SVG}
          </div>
        </div>
        <div class="ios-row">
          <div>
            <div class="row-title">Alex vs Maya</div>
            <div class="row-sub">Alex won · Dec 16, 2026</div>
          </div>
          <div class="hist-right">
            <span class="hist-score">11 – 9</span>
            ${CHEVRON_SVG}
          </div>
        </div>
      </div>
    </div>
  </div>
  <div class="ios-home"></div>
</body></html>`;
}

function renderIosStatsHtml() {
  const weeks = [
    { label: "Nov 9", v: 2, o: 2 },
    { label: "Nov 16", v: 3, o: 1 },
    { label: "Nov 23", v: 2, o: 3 },
    { label: "Nov 30", v: 3, o: 2 },
    { label: "Dec 7", v: 3, o: 2 },
    { label: "Dec 14", v: 4, o: 1 },
  ];
  const chartW = 940;
  const chartH = 360;
  const plotL = 68;
  const plotR = 924;
  const plotT = 22;
  const plotB = 294;
  const plotH = plotB - plotT;
  const stepX = (plotR - plotL) / weeks.length;

  const gridLines = [0, 1, 2, 3, 4]
    .map((tick) => {
      const y = plotB - (tick / 4) * plotH;
      return `
        <line x1="${plotL}" y1="${y}" x2="${plotR}" y2="${y}" stroke="${colors.chartGrid}" stroke-width="2.5" ${tick > 0 ? 'stroke-dasharray="7 9"' : ""}/>
        <text x="${plotL - 22}" y="${y + 12}" text-anchor="end" font-size="32" fill="${colors.chartAxis}">${tick}</text>
      `;
    })
    .join("");

  const bars = weeks
    .map((w, i) => {
      const cx = plotL + stepX * (i + 0.5);
      const barW = 42;
      const gap = 10;
      const hV = (w.v / 4) * plotH;
      const hO = (w.o / 4) * plotH;
      return `
        <rect x="${cx - barW - gap / 2}" y="${plotB - hV}" width="${barW}" height="${hV}" rx="8" fill="${colors.chartFirst}"/>
        <rect x="${cx + gap / 2}" y="${plotB - hO}" width="${barW}" height="${hO}" rx="8" fill="${colors.chartSecond}"/>
        <text x="${cx}" y="${plotB + 48}" text-anchor="middle" font-size="31" fill="${colors.chartAxis}">${w.label}</text>
      `;
    })
    .join("");

  const formChips = ["W", "W", "W", "W", "L", "W", "L", "W", "W", "L"]
    .map((r) => {
      const won = r === "W";
      return `<span class="form-chip" style="background:${won ? colors.open : colors.abandoned};color:${won ? colors.openText : colors.abandonedText};">${r}</span>`;
    })
    .join("");

  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  ${IOS_BASE_CSS}
  .h2h-cards {
    padding: 32px;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 26px;
  }
  .h2h-card {
    padding: 34px 36px;
    border-radius: 32px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .h2h-name { font-size: 46px; font-weight: 600; color: ${colors.text}; }
  .h2h-wins {
    font-family: ui-rounded, "SF Pro Rounded", -apple-system, sans-serif;
    font-size: 76px;
    font-weight: 700;
    line-height: 1.05;
  }
  .h2h-stat { font-size: 38px; color: ${colors.text}; }
  .h2h-foot { font-size: 34px; color: ${colors.mutedText}; margin-top: 4px; }
  .form-block { padding: 34px 46px 40px; display: flex; flex-direction: column; gap: 22px; }
  .form-title { font-size: 42px; font-weight: 600; color: ${colors.text}; }
  .form-row { display: flex; gap: 14px; }
  .form-chip {
    width: 82px;
    height: 82px;
    border-radius: 22px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 36px;
    font-weight: 700;
  }
  .trends-box {
    padding: 38px 44px 42px;
    display: flex;
    flex-direction: column;
    gap: 26px;
  }
  .segmented {
    display: grid;
    grid-template-columns: 1fr 1fr;
    background: #e6ecf5;
    padding: 7px;
    border-radius: 24px;
  }
  .seg-item {
    text-align: center;
    padding: 16px 0;
    border-radius: 19px;
    font-size: 40px;
    font-weight: 600;
    color: ${colors.mutedText};
  }
  .seg-item.active {
    background: ${colors.card};
    color: ${colors.text};
    box-shadow: 0 3px 10px rgba(21, 36, 62, 0.1);
  }
  .trend-sub { font-size: 36px; color: ${colors.chartAxis}; }
  .trend-legend { display: flex; align-items: center; gap: 38px; font-size: 38px; font-weight: 600; }
  .legend-dot {
    width: 24px;
    height: 24px;
    border-radius: 6px;
    display: inline-block;
    margin-right: 12px;
    vertical-align: -2px;
  }
  .finished-row {
    display: flex;
    align-items: center;
    gap: 28px;
  }
  .fin-score { font-size: 48px; font-weight: 700; color: ${colors.text}; }
  .fin-date { font-size: 38px; color: ${colors.mutedText}; margin-left: auto; }
</style></head>
<body>
  ${IOS_STATUS_BAR}
  <div class="ios-navbar">
    <div class="ios-back">
      <svg width="32" height="54" viewBox="0 0 12 21" fill="none"><path d="M10.5 1.5L1.5 10.5L10.5 19.5" stroke="${colors.action}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <span>My Profile</span>
    </div>
    <div class="ios-nav-title">Head-to-head</div>
    <div class="ios-nav-spacer"></div>
  </div>

  <div class="ios-body" style="padding-top:36px;gap:38px;">
    <div class="ios-group">
      <div class="ios-row">
        <span style="font-size:48px;font-weight:500;">Opponent</span>
        <span style="font-size:48px;color:${colors.mutedText};display:flex;align-items:center;gap:14px;">
          Alex
          <svg width="32" height="32" viewBox="0 0 16 16" fill="none"><path d="M4.5 6L8 2.5L11.5 6M4.5 10L8 13.5L11.5 10" stroke="#75849a" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </span>
      </div>
    </div>

    <div>
      <div class="ios-section-label">Head-to-head</div>
      <div class="ios-group">
        <div class="h2h-cards">
          <div class="h2h-card" style="background:${playerTints[0]};">
            <div class="h2h-name">Maya (you)</div>
            <div class="h2h-wins" style="color:${colors.chartFirst};">17 wins</div>
            <div class="h2h-stat">269 points</div>
            <div class="h2h-stat">52.0% point share</div>
            <div class="h2h-foot">Longest streak 4</div>
          </div>
          <div class="h2h-card" style="background:${playerTints[1]};">
            <div class="h2h-name">Alex</div>
            <div class="h2h-wins" style="color:${colors.chartSecond};">11 wins</div>
            <div class="h2h-stat">248 points</div>
            <div class="h2h-stat">48.0% point share</div>
            <div class="h2h-foot">Longest streak 3</div>
          </div>
        </div>
        <div class="ios-row">
          <span style="font-size:46px;">Current win streak</span>
          <span style="font-size:46px;color:${colors.mutedText};">Maya · 4</span>
        </div>
        <div class="ios-row" style="display:block;padding:0;">
          <div class="form-block">
            <div class="form-title">Recent form</div>
            <div class="form-row">${formChips}</div>
          </div>
        </div>
      </div>
    </div>

    <div>
      <div class="ios-section-label">Trends</div>
      <div class="ios-group">
        <div class="trends-box">
          <div class="segmented">
            <div class="seg-item active">By week</div>
            <div class="seg-item">By month</div>
          </div>
          <div class="trend-sub">28 games · 6 periods shown</div>
          <div class="trend-legend">
            <span style="color:${colors.chartFirst};"><span class="legend-dot" style="background:${colors.chartFirst};"></span>Maya 17 wins</span>
            <span style="color:${colors.chartSecond};"><span class="legend-dot" style="background:${colors.chartSecond};"></span>Alex 11 wins</span>
          </div>
          <svg width="${chartW}" height="${chartH}" viewBox="0 0 ${chartW} ${chartH}" style="width:100%;height:auto;display:block;">
            ${gridLines}
            ${bars}
          </svg>
          <div class="trend-sub">Dec 14 · Maya 4 wins · Alex 1 win</div>
        </div>
      </div>
    </div>

    <div>
      <div class="ios-section-label">Finished games</div>
      <div class="ios-group">
        <div class="ios-row">
          <div class="finished-row" style="width:100%;">
            <span class="ios-pill ios-pill-open">Win</span>
            <span class="fin-score">11 – 8</span>
            <span class="fin-date">Dec 18</span>
            ${CHEVRON_SVG}
          </div>
        </div>
      </div>
    </div>
  </div>

  <div class="ios-tabbar">
    <div class="ios-tab">
      <svg width="68" height="68" viewBox="0 0 24 24" fill="none"><path d="M8 21h8M12 17v4M6 4h12v4a6 6 0 0 1-12 0V4Z" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 6H4a2 2 0 0 0 0 4h2M18 6h2a2 2 0 0 1 0 4h-2" stroke="currentColor" stroke-width="1.8"/></svg>
      <span>Competitions</span>
    </div>
    <div class="ios-tab">
      <svg width="68" height="68" viewBox="0 0 24 24" fill="none"><circle cx="9" cy="8" r="3.2" stroke="currentColor" stroke-width="1.8"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="16.5" cy="9.5" r="2.5" stroke="currentColor" stroke-width="1.8"/><path d="M15.5 18.8a4.5 4.5 0 0 1 5.5-2.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
      <span>Players</span>
    </div>
    <div class="ios-tab active">
      <svg width="68" height="68" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="7.5" r="3.8" fill="currentColor"/><path d="M4.5 20v-1.2C4.5 14.8 7.8 13 12 13s7.5 1.8 7.5 5.8V20" fill="currentColor"/></svg>
      <span>Profile</span>
    </div>
  </div>
  <div class="ios-home"></div>
</body></html>`;
}

function renderIosProgressionHtml() {
  const rallies = [
    [1, 0],
    [1, 1],
    [2, 1],
    [2, 2],
    [2, 3],
    [2, 4],
    [3, 4],
    [3, 5],
    [4, 5],
    [5, 5],
    [6, 5],
    [6, 6],
    [7, 6],
    [7, 7],
    [8, 7],
    [8, 8],
    [9, 8],
    [10, 8],
    [11, 8],
  ];
  const selectedRally = 17;
  const chartW = 980;
  const chartH = 470;
  const plotL = 78;
  const plotR = 958;
  const plotT = 26;
  const plotB = 398;
  const midY = (plotT + plotB) / 2;
  const halfH = (plotB - plotT) / 2;
  const limit = 3;
  const stepX = (plotR - plotL) / rallies.length;

  const yTicks = [3, 2, 1, 0, -1, -2, -3]
    .map((tick) => {
      const y = midY - (tick / limit) * halfH;
      const label = tick > 0 ? `+${tick}` : String(tick);
      return `
        <line x1="${plotL}" y1="${y}" x2="${plotR}" y2="${y}" stroke="${tick === 0 ? colors.chartTie : colors.chartGrid}" stroke-width="${tick === 0 ? 3 : 2.2}" ${tick === 0 ? "" : 'stroke-dasharray="7 9"'}/>
        <text x="${plotL - 20}" y="${y + 11}" text-anchor="end" font-size="30" fill="${colors.chartAxis}">${label}</text>
      `;
    })
    .join("");

  const xLabels = [1, 5, 10, 15, 19]
    .map((n) => {
      const cx = plotL + stepX * (n - 0.5);
      return `<text x="${cx}" y="${plotB + 52}" text-anchor="middle" font-size="30" fill="${colors.chartAxis}">${n}</text>`;
    })
    .join("");

  const selX = plotL + stepX * (selectedRally - 1);
  const selHighlight = `<rect x="${selX}" y="${plotT}" width="${stepX}" height="${plotB - plotT}" fill="${colors.chartSelection}" rx="6"/>`;

  const bars = rallies
    .map(([v, o], idx) => {
      const margin = v - o;
      const cx = plotL + stepX * (idx + 0.5);
      const barW = stepX * 0.66;
      if (margin === 0) {
        return `<circle cx="${cx}" cy="${midY}" r="9" fill="${colors.chartTie}"/>`;
      }
      const h = (Math.abs(margin) / limit) * halfH;
      const y = margin > 0 ? midY - h : midY;
      const fill = margin > 0 ? colors.chartFirst : colors.chartSecond;
      return `<rect x="${cx - barW / 2}" y="${y}" width="${barW}" height="${h}" rx="6" fill="${fill}"/>`;
    })
    .join("");

  const selMargin =
    rallies[selectedRally - 1][0] - rallies[selectedRally - 1][1];
  const selDot = `<circle cx="${plotL + stepX * (selectedRally - 0.5)}" cy="${midY - (selMargin / limit) * halfH}" r="14" fill="${colors.chartFirst}" stroke="#fff" stroke-width="4"/>`;

  const moments = [
    { rally: 8, label: "Alex’s biggest lead", v: 3, o: 5 },
    { rally: 10, label: "Level again", v: 5, o: 5 },
    { rally: 16, label: "Last tie", v: 8, o: 8 },
    {
      rally: 17,
      label: "Maya took the final lead",
      v: 9,
      o: 8,
      selected: true,
    },
    { rally: 19, label: "Maya won", v: 11, o: 8 },
  ];

  const momentRows = moments
    .map(
      (m) => `
      <div class="moment-row ${m.selected ? "selected" : ""}">
        <div>
          <div class="moment-rally">Rally ${m.rally}</div>
          <div class="moment-label">${m.label}</div>
        </div>
        <div class="moment-chips">
          <span class="score-chip" style="background:${playerTints[0]};color:${colors.chartFirst};">${m.v}</span>
          <span class="score-chip" style="background:${playerTints[1]};color:${colors.chartSecond};">${m.o}</span>
        </div>
      </div>
    `,
    )
    .join("");

  const sliderPct = ((selectedRally - 1) / (rallies.length - 1)) * 100;

  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  ${IOS_BASE_CSS}
  .prog-card {
    background: ${colors.card};
    border-radius: 36px;
    padding: 42px 44px;
    display: flex;
    flex-direction: column;
    gap: 28px;
  }
  .prog-title { font-size: 56px; font-weight: 700; letter-spacing: -0.02em; }
  .prog-sub { font-size: 38px; color: ${colors.mutedText}; margin-top: 8px; }
  .inspect-box {
    background: ${colors.secondary};
    border-radius: 28px;
    padding: 32px 36px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .inspect-rally { font-size: 36px; font-weight: 600; color: ${colors.chartAxis}; }
  .inspect-score { font-size: 54px; font-weight: 700; display: flex; gap: 18px; align-items: baseline; }
  .inspect-event { font-size: 38px; color: ${colors.chartAxis}; }
  .axis-tag { font-size: 36px; font-weight: 600; }
  .chart-foot { display: flex; justify-content: space-between; align-items: baseline; }
  .slider-head { display: flex; justify-content: space-between; font-size: 42px; font-weight: 600; margin-top: 4px; }
  .slider-track {
    position: relative;
    height: 12px;
    border-radius: 999px;
    background: #dbe3f0;
    margin: 22px 0 18px;
  }
  .slider-fill {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: ${sliderPct}%;
    border-radius: 999px;
    background: ${colors.chartFirst};
  }
  .slider-thumb {
    position: absolute;
    left: ${sliderPct}%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: 72px;
    height: 72px;
    border-radius: 999px;
    background: #ffffff;
    box-shadow: 0 6px 20px rgba(21, 36, 62, 0.22), 0 1px 4px rgba(21, 36, 62, 0.14);
  }
  .moments-head { font-size: 44px; font-weight: 600; margin-top: 6px; }
  .moments-list { display: flex; flex-direction: column; gap: 10px; }
  .moment-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 20px 24px;
    border-radius: 24px;
  }
  .moment-row.selected { background: ${colors.chartSelection}; }
  .moment-rally { font-size: 34px; color: ${colors.chartAxis}; }
  .moment-label { font-size: 42px; font-weight: 500; margin-top: 4px; }
  .moment-row.selected .moment-label { font-weight: 600; }
  .moment-chips { display: flex; gap: 14px; }
  .score-chip {
    min-width: 72px;
    height: 68px;
    padding: 0 16px;
    border-radius: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 40px;
    font-weight: 700;
  }
</style></head>
<body>
  ${IOS_STATUS_BAR}
  <div class="ios-navbar">
    <div class="ios-back">
      <svg width="32" height="54" viewBox="0 0 12 21" fill="none"><path d="M10.5 1.5L1.5 10.5L10.5 19.5" stroke="${colors.action}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <span>Head-to-head</span>
    </div>
    <div class="ios-nav-title">Game progression</div>
    <div class="ios-nav-spacer"></div>
  </div>

  <div class="ios-body" style="padding-top:36px;gap:34px;">
    <div style="padding:0 12px;">
      <div class="prog-title">Maya 11 – 8 Alex</div>
      <div class="prog-sub">Maya won · Dec 18, 2026</div>
    </div>

    <div class="prog-card">
      <div class="inspect-box">
        <div class="inspect-rally">Rally 17 of 19</div>
        <div class="inspect-score">
          <span style="color:${colors.chartFirst};">Maya 9</span>
          <span style="color:${colors.chartAxis};">–</span>
          <span style="color:${colors.chartSecond};">8 Alex</span>
        </div>
        <div class="inspect-event">Maya scored · Final lead established</div>
      </div>

      <div class="axis-tag" style="color:${colors.chartFirst};">Maya ahead</div>
      <svg width="${chartW}" height="${chartH}" viewBox="0 0 ${chartW} ${chartH}" style="width:100%;height:auto;display:block;">
        ${selHighlight}
        ${yTicks}
        ${bars}
        ${selDot}
        ${xLabels}
      </svg>
      <div class="chart-foot">
        <span class="axis-tag" style="color:${colors.chartSecond};">Alex ahead</span>
        <span style="font-size:34px;color:${colors.chartAxis};">Dots mark ties · Rally</span>
      </div>

      <div>
        <div class="slider-head">
          <span>Inspect rally</span>
          <span style="color:${colors.chartAxis};font-weight:500;">17 / 19</span>
        </div>
        <div class="slider-track">
          <div class="slider-fill"></div>
          <div class="slider-thumb"></div>
        </div>
      </div>

      <div class="moments-head">Key moments</div>
      <div class="moments-list">${momentRows}</div>
    </div>
  </div>
  <div class="ios-home"></div>
</body></html>`;
}

// ---------------------------------------------------------------------------
// Apple Watch UI-only HTML templates (416 x 496, matches WatchGameView & WatchEffects)
// ---------------------------------------------------------------------------

function renderWatchSwitchHandsHtml() {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 416px;
    height: 496px;
    overflow: hidden;
    background: ${colors.header};
    color: ${colors.headerText};
    font-family: -apple-system, "SF Compact", "SF Pro Display", sans-serif;
    -webkit-font-smoothing: antialiased;
    font-variant-numeric: tabular-nums;
    position: relative;
  }
  .wave-overlay {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .clock {
    position: absolute;
    top: 32px;
    right: 42px;
    font-size: 32px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: ${colors.headerText};
  }
  .content {
    position: absolute;
    inset: 82px 22px 24px 22px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .row {
    flex: 1;
    border-radius: 22px;
    padding: 12px 22px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .row.serving { background: ${colors.servingRow}; }
  .name { font-size: 36px; font-weight: 600; line-height: 1.1; }
  .serves { font-size: 23px; font-weight: 600; margin-top: 5px; opacity: 0.94; }
  .score {
    font-family: ui-rounded, "SF Compact Rounded", "SF Pro Rounded", sans-serif;
    font-size: 74px;
    font-weight: 700;
    line-height: 1;
  }
  .status {
    height: 62px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 28px;
    font-weight: 600;
    color: ${colors.rose};
    letter-spacing: -0.01em;
  }
</style></head>
<body>
  <svg class="wave-overlay" width="416" height="496" viewBox="0 0 416 496" fill="none">
    <rect x="8" y="8" width="400" height="480" rx="86" stroke="${colors.rose}" stroke-opacity="0.72" stroke-width="3.2"/>
    <path d="M 110 8 L 322 8 A 86 86 0 0 1 408 94 L 408 260" stroke="${colors.rose}" stroke-opacity="0.48" stroke-width="12" stroke-linecap="round"/>
    <path d="M 255 8 L 322 8 A 86 86 0 0 1 408 94 L 408 242" stroke="${colors.headerText}" stroke-width="5" stroke-linecap="round"/>
  </svg>
  <div class="clock">13:42</div>
  <div class="content">
    <div class="row serving">
      <div>
        <div class="name">Maya</div>
        <div class="serves">Serves next</div>
      </div>
      <div class="score">6</div>
    </div>
    <div class="row">
      <div>
        <div class="name">Alex</div>
      </div>
      <div class="score">5</div>
    </div>
    <div class="status">Switch hands</div>
  </div>
</body></html>`;
}

// ---------------------------------------------------------------------------
// Store Showcase Slide Builder (App Store iPhone & Google Play Phone)
// ---------------------------------------------------------------------------

function buildShowcaseSlideHtml({
  width,
  height,
  platform, // "ios" | "android"
  theme, // "hero" | "dark" | "light"
  headline,
  subtitle,
  phoneScreenUri,
  watchScreenUri = null,
  showBrandLockup = false,
}) {
  const s = width / 1206;
  const px = (v) => `${(v * s).toFixed(2)}px`;
  const isLight = theme === "light";
  const isHero = theme === "hero";
  const isIos = platform === "ios";

  const bgCss = isHero
    ? "background: linear-gradient(175deg, #0f1b30 0%, #15243e 52%, #0e192d 100%);"
    : isLight
      ? "background: linear-gradient(172deg, #f8faff 0%, #f1f5fc 55%, #e5edf8 100%);"
      : "background: linear-gradient(168deg, #1b2f52 0%, #15243e 46%, #0d182b 100%);";

  const titleColor = isLight ? colors.header : colors.headerText;
  const subColor = isLight ? colors.mutedText : "rgba(247, 249, 255, 0.80)";
  const lineColor = isLight
    ? "rgba(21, 36, 62, 0.06)"
    : "rgba(247, 249, 255, 0.07)";

  const phoneAspect = isIos ? 1206 / 2622 : 1080 / 1920;

  // Tight, balanced header zone so every headline locks to one line and the UI leads.
  const copyTop = showBrandLockup
    ? Math.round(height * 0.042)
    : Math.round(height * 0.052);
  const stageTop = isIos
    ? Math.round(height * (showBrandLockup ? 0.214 : 0.184))
    : Math.round(height * (showBrandLockup ? 0.252 : 0.214));

  const singleScreenW = Math.round(width * (isIos ? 0.77 : 0.725));
  const singleScreenH = Math.round(singleScreenW / phoneAspect);
  const bezelPad = Math.round(width * (isIos ? 0.022 : 0.02));
  const screenRadius = Math.round(width * (isIos ? 0.095 : 0.052));
  const frameRadius = screenRadius + bezelPad;

  const dualScreenW = Math.round(width * (isIos ? 0.65 : 0.615));
  const dualScreenH = Math.round(dualScreenW / phoneAspect);
  const dualBezel = Math.round(width * (isIos ? 0.019 : 0.018));
  const dualScreenR = Math.round(width * (isIos ? 0.08 : 0.044));
  const dualFrameR = dualScreenR + dualBezel;

  const iosWatchW = Math.round(width * 0.39);
  const iosWatchH = Math.round(iosWatchW * (496 / 416));
  const wearWatchD = Math.round(width * 0.425);

  const heroPhotoLayer = isHero
    ? `<img class="hero-photo" src="${ASSETS.background}" alt="" />
       <div class="hero-scrim"></div>`
    : "";

  const courtLines = `
    <svg class="court-lines" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">
      <line x1="${(width * 0.5).toFixed(1)}" y1="0" x2="${(width * 0.5).toFixed(1)}" y2="${height}" stroke="${lineColor}" stroke-width="${px(2)}"/>
      <line x1="0" y1="${(stageTop + 28 * s).toFixed(1)}" x2="${width}" y2="${(stageTop + 28 * s).toFixed(1)}" stroke="${lineColor}" stroke-width="${px(2)}"/>
      <rect x="${px(46)}" y="${px(46)}" width="${(width - 92 * s).toFixed(1)}" height="${(height - 92 * s).toFixed(1)}" rx="${px(32)}" stroke="${lineColor}" stroke-width="${px(2)}"/>
    </svg>
  `;

  const brandLockup = showBrandLockup
    ? `<div class="brand-lockup">
         <img src="${ASSETS.glyph}" alt="" class="brand-glyph"/>
         <span>Uchiva</span>
       </div>`
    : "";

  const androidCamera = !isIos ? '<div class="android-camera"></div>' : "";

  let stageHtml = "";
  if (watchScreenUri) {
    const watchHtml = isIos
      ? `<div class="apple-watch-shell">
           <div class="aw-crown"></div>
           <div class="aw-side-btn"></div>
           <div class="aw-bezel">
             <div class="aw-screen">
               <img src="${watchScreenUri}" alt="" />
             </div>
           </div>
         </div>`
      : `<div class="wear-watch-shell">
           <div class="wear-strap wear-strap-top"></div>
           <div class="wear-strap wear-strap-bottom"></div>
           <div class="wear-crown"></div>
           <div class="wear-bezel">
             <div class="wear-screen">
               <img src="${watchScreenUri}" alt="" />
             </div>
           </div>
         </div>`;

    stageHtml = `
      <div class="stage-dual">
        <div class="phone-frame phone-dual">
          <div class="phone-screen phone-screen-dual">
            ${androidCamera}
            <img src="${phoneScreenUri}" alt="" />
          </div>
        </div>
        ${watchHtml}
      </div>
    `;
  } else {
    stageHtml = `
      <div class="stage-single">
        <div class="phone-frame phone-single">
          <div class="phone-screen phone-screen-single">
            ${androidCamera}
            <img src="${phoneScreenUri}" alt="" />
          </div>
        </div>
      </div>
    `;
  }

  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${width}px;
    height: ${height}px;
    overflow: hidden;
    position: relative;
    ${bgCss}
    font-family: "Basis Grotesque Pro", -apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .hero-photo {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    opacity: 0.28;
    filter: saturate(0.88) contrast(1.06);
  }
  .hero-scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      180deg,
      rgba(13, 24, 43, 0.88) 0%,
      rgba(21, 36, 62, 0.72) 42%,
      rgba(13, 24, 43, 0.9) 100%
    );
  }
  .court-lines {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .copy {
    position: absolute;
    top: ${copyTop}px;
    left: ${px(72)};
    right: ${px(72)};
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    z-index: 3;
  }
  .brand-lockup {
    display: inline-flex;
    align-items: center;
    gap: ${px(16)};
    margin-bottom: ${px(26)};
    font-size: ${px(44)};
    font-weight: 700;
    letter-spacing: -0.02em;
    color: ${colors.headerText};
  }
  .brand-glyph {
    width: ${px(56)};
    height: ${px(56)};
    display: block;
  }
  .headline {
    font-size: ${px(isIos ? 88 : 86)};
    font-weight: 700;
    line-height: 1.06;
    letter-spacing: -0.03em;
    color: ${titleColor};
    max-width: 100%;
    text-wrap: balance;
  }
  .subtitle {
    margin-top: ${px(isIos ? 24 : 20)};
    font-size: ${px(isIos ? 42 : 40)};
    font-weight: 400;
    line-height: 1.32;
    letter-spacing: -0.01em;
    color: ${subColor};
    max-width: ${px(980)};
    text-wrap: balance;
  }
  .stage-single {
    position: absolute;
    top: ${stageTop}px;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    justify-content: center;
    align-items: flex-start;
    z-index: 2;
  }
  .stage-dual {
    position: absolute;
    top: ${stageTop}px;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 2;
  }
  .phone-frame {
    background: linear-gradient(155deg, #2b3446 0%, #111622 38%, #090d16 100%);
    box-shadow: ${
      isLight
        ? `0 ${px(48)} ${px(110)} rgba(16, 28, 49, 0.24), 0 ${px(14)} ${px(34)} rgba(16, 28, 49, 0.14)`
        : `0 ${px(56)} ${px(120)} rgba(4, 9, 20, 0.56), 0 ${px(18)} ${px(38)} rgba(4, 9, 20, 0.36)`
    };
    position: relative;
  }
  .phone-frame::after {
    content: "";
    position: absolute;
    inset: ${px(2)};
    border-radius: inherit;
    border: ${px(2.5)} solid rgba(255, 255, 255, 0.16);
    pointer-events: none;
  }
  .phone-single {
    padding: ${bezelPad}px;
    border-radius: ${frameRadius}px;
  }
  .phone-screen {
    position: relative;
    overflow: hidden;
    background: ${colors.panel};
  }
  .phone-screen-single {
    width: ${singleScreenW}px;
    height: ${singleScreenH}px;
    border-radius: ${screenRadius}px;
  }
  .phone-dual {
    position: absolute;
    left: ${Math.round(width * 0.064)}px;
    top: ${px(8)};
    padding: ${dualBezel}px;
    border-radius: ${dualFrameR}px;
  }
  .phone-screen-dual {
    width: ${dualScreenW}px;
    height: ${dualScreenH}px;
    border-radius: ${dualScreenR}px;
  }
  .phone-screen img {
    width: 100%;
    height: 100%;
    display: block;
    object-fit: cover;
  }
  .android-camera {
    position: absolute;
    top: ${px(18)};
    left: 50%;
    transform: translateX(-50%);
    width: ${px(24)};
    height: ${px(24)};
    border-radius: 999px;
    background: #090d16;
    z-index: 4;
  }
  /* Apple Watch hardware frame */
  .apple-watch-shell {
    position: absolute;
    right: ${Math.round(width * 0.056)}px;
    bottom: ${Math.round(height * 0.095)}px;
    z-index: 4;
  }
  .aw-bezel {
    padding: ${px(26)};
    border-radius: ${px(108)};
    background: linear-gradient(148deg, #323b4e 0%, #141925 46%, #0b0f17 100%);
    box-shadow: 0 ${px(44)} ${px(96)} rgba(3, 8, 18, 0.66), 0 ${px(12)} ${px(28)} rgba(3, 8, 18, 0.42);
    position: relative;
  }
  .aw-bezel::after {
    content: "";
    position: absolute;
    inset: ${px(2)};
    border-radius: inherit;
    border: ${px(2.5)} solid rgba(255, 255, 255, 0.18);
    pointer-events: none;
  }
  .aw-screen {
    width: ${iosWatchW}px;
    height: ${iosWatchH}px;
    border-radius: ${px(86)};
    overflow: hidden;
    background: ${colors.header};
  }
  .aw-screen img { width: 100%; height: 100%; display: block; object-fit: cover; }
  .aw-crown {
    position: absolute;
    right: ${px(-18)};
    top: 26%;
    width: ${px(20)};
    height: ${px(96)};
    border-radius: ${px(8)};
    background: linear-gradient(180deg, #4b556b 0%, #232a38 50%, #3a4356 100%);
  }
  .aw-side-btn {
    position: absolute;
    right: ${px(-11)};
    top: 52%;
    width: ${px(12)};
    height: ${px(120)};
    border-radius: ${px(6)};
    background: linear-gradient(180deg, #353f52 0%, #1a202d 100%);
  }
  /* Wear OS round watch hardware frame */
  .wear-watch-shell {
    position: absolute;
    right: ${Math.round(width * 0.052)}px;
    bottom: ${Math.round(height * 0.115)}px;
    z-index: 4;
  }
  .wear-strap {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    width: ${Math.round(wearWatchD * 0.44)}px;
    height: ${px(88)};
    background: linear-gradient(90deg, #0d1320 0%, #1d2638 50%, #0d1320 100%);
    z-index: -1;
  }
  .wear-strap-top { top: ${px(-56)}; border-radius: ${px(20)} ${px(20)} 0 0; }
  .wear-strap-bottom { bottom: ${px(-56)}; border-radius: 0 0 ${px(20)} ${px(20)}; }
  .wear-bezel {
    padding: ${px(24)};
    border-radius: 999px;
    background: linear-gradient(145deg, #3b465c 0%, #151b28 48%, #0a0f18 100%);
    box-shadow: 0 ${px(42)} ${px(92)} rgba(3, 8, 18, 0.65), 0 ${px(12)} ${px(28)} rgba(3, 8, 18, 0.4);
    position: relative;
  }
  .wear-bezel::after {
    content: "";
    position: absolute;
    inset: ${px(2)};
    border-radius: 999px;
    border: ${px(2.5)} solid rgba(255, 255, 255, 0.2);
    pointer-events: none;
  }
  .wear-screen {
    width: ${wearWatchD}px;
    height: ${wearWatchD}px;
    border-radius: 999px;
    overflow: hidden;
    background: ${colors.header};
  }
  .wear-screen img { width: 100%; height: 100%; display: block; object-fit: cover; }
  .wear-crown {
    position: absolute;
    right: ${px(-15)};
    top: 50%;
    transform: translateY(-50%);
    width: ${px(18)};
    height: ${px(64)};
    border-radius: ${px(8)};
    background: linear-gradient(180deg, #4b556b 0%, #232a38 50%, #3a4356 100%);
  }
</style></head>
<body>
  ${heroPhotoLayer}
  ${courtLines}
  <div class="copy">
    ${brandLockup}
    <h1 class="headline">${headline}</h1>
    <p class="subtitle">${subtitle}</p>
  </div>
  ${stageHtml}
</body></html>`;
}

// ---------------------------------------------------------------------------
// Authentic Native UI HTML Templates — iPad (1668 x 2224) & Android Tablet (1600 x 1000)
// Mirrors apps/apple/iPhone/* (universal iPhone + iPad) and apps/android/mobile/*
// ---------------------------------------------------------------------------

const IPAD_STATUS_BAR = `
  <div class="ipad-status">
    <div class="ipad-status-left">
      <span>14:00</span>
      <span class="ipad-date">Fri Dec 18</span>
    </div>
    <div class="ipad-indicators">
      <svg width="40" height="28" viewBox="0 0 16 12" fill="none">
        <path d="M8 9.7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Z" fill="#17243b"/>
        <path d="M4.6 7.5a4.8 4.8 0 0 1 6.8 0" stroke="#17243b" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M1.8 4.6a8.8 8.8 0 0 1 12.4 0" stroke="#17243b" stroke-width="1.6" stroke-linecap="round"/>
      </svg>
      <span class="ipad-batt-pct">100%</span>
      <svg width="64" height="30" viewBox="0 0 27 13" fill="none">
        <rect x="0.75" y="0.75" width="22.5" height="11.5" rx="3.2" stroke="#17243b" stroke-opacity="0.38" stroke-width="1.2"/>
        <rect x="2.4" y="2.4" width="19.2" height="8.2" rx="1.8" fill="#17243b"/>
        <path d="M24.8 4.4v4.2a1.8 1.8 0 0 0 0-4.2Z" fill="#17243b" fill-opacity="0.45"/>
      </svg>
    </div>
  </div>
`;

const IPAD_BASE_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1668px;
    height: 2224px;
    overflow: hidden;
    position: relative;
    background: ${colors.panel};
    color: ${colors.text};
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Helvetica Neue", sans-serif;
    -webkit-font-smoothing: antialiased;
    font-variant-numeric: tabular-nums;
  }
  .ipad-status {
    height: 68px;
    padding: 18px 46px 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 28px;
    font-weight: 600;
    color: ${colors.text};
  }
  .ipad-status-left { display: flex; align-items: center; gap: 22px; }
  .ipad-date { font-weight: 500; }
  .ipad-indicators { display: flex; align-items: center; gap: 14px; }
  .ipad-batt-pct { font-size: 25px; font-weight: 600; }
  .ipad-navbar {
    height: 112px;
    padding: 0 56px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .ipad-glass-circle {
    width: 78px;
    height: 78px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.88);
    border: 1.5px solid rgba(215, 224, 238, 0.95);
    box-shadow: 0 6px 20px rgba(21, 36, 62, 0.08);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .ipad-glass-pill {
    height: 78px;
    padding: 0 30px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.88);
    border: 1.5px solid rgba(215, 224, 238, 0.95);
    box-shadow: 0 6px 20px rgba(21, 36, 62, 0.08);
    display: inline-flex;
    align-items: center;
    gap: 14px;
    font-size: 32px;
    font-weight: 700;
    color: ${colors.text};
  }
  .ipad-glass-actions {
    height: 78px;
    padding: 0 24px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.88);
    border: 1.5px solid rgba(215, 224, 238, 0.95);
    box-shadow: 0 6px 20px rgba(21, 36, 62, 0.08);
    display: inline-flex;
    align-items: center;
    gap: 28px;
  }
  .ipad-body {
    max-width: 1360px;
    margin: 0 auto;
    padding: 20px 44px 0;
    display: flex;
    flex-direction: column;
    gap: 36px;
  }
  .ipad-section-label {
    font-size: 30px;
    font-weight: 500;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    color: ${colors.mutedText};
    padding: 0 36px 14px;
  }
  .ipad-group {
    background: ${colors.card};
    border-radius: 32px;
    overflow: hidden;
    border: 1.5px solid rgba(215, 224, 238, 0.72);
  }
  .ipad-row {
    padding: 30px 42px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
    position: relative;
  }
  .ipad-row + .ipad-row::before {
    content: "";
    position: absolute;
    left: 42px;
    right: 0;
    top: 0;
    height: 1.5px;
    background: #e5ebf4;
  }
  .ipad-pill {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 9px 22px;
    border-radius: 999px;
    font-size: 30px;
    font-weight: 600;
  }
  .ipad-pill-live { background: ${colors.live}; color: ${colors.liveText}; }
  .ipad-pill-open { background: ${colors.open}; color: ${colors.openText}; }
  .ipad-avatar {
    width: 82px;
    height: 82px;
    border-radius: 999px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 34px;
    font-weight: 700;
    flex-shrink: 0;
  }
  .ipad-floating-tabs {
    position: absolute;
    left: 50%;
    bottom: 58px;
    transform: translateX(-50%);
    height: 126px;
    padding: 12px 20px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.92);
    border: 1.5px solid rgba(215, 224, 238, 0.95);
    box-shadow: 0 18px 46px rgba(21, 36, 62, 0.14);
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .ipad-ftab {
    height: 100px;
    padding: 0 46px;
    border-radius: 999px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    font-size: 26px;
    font-weight: 600;
    color: ${colors.text};
  }
  .ipad-ftab.active {
    background: rgba(21, 36, 62, 0.06);
    color: ${colors.action};
  }
  .ipad-home {
    position: absolute;
    left: 50%;
    bottom: 18px;
    transform: translateX(-50%);
    width: 440px;
    height: 11px;
    border-radius: 999px;
    background: #17243b;
  }
  .chevron { width: 20px; height: 34px; flex-shrink: 0; }
`;

function renderIpadTabBar(activeTab) {
  return `
    <div class="ipad-floating-tabs">
      <div class="ipad-ftab ${activeTab === "competitions" ? "active" : ""}">
        <svg width="46" height="46" viewBox="0 0 24 24" fill="none"><path d="M8 21h8M12 17v4M6 4h12v4a6 6 0 0 1-12 0V4Z" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 6H4a2 2 0 0 0 0 4h2M18 6h2a2 2 0 0 1 0 4h-2" stroke="currentColor" stroke-width="1.9"/></svg>
        <span>Competitions</span>
      </div>
      <div class="ipad-ftab ${activeTab === "players" ? "active" : ""}">
        <svg width="46" height="46" viewBox="0 0 24 24" fill="none"><circle cx="9" cy="8" r="3.2" stroke="currentColor" stroke-width="1.9"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="16.5" cy="9.5" r="2.5" stroke="currentColor" stroke-width="1.9"/><path d="M15.5 18.8a4.5 4.5 0 0 1 5.5-2.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>
        <span>Players</span>
      </div>
      <div class="ipad-ftab ${activeTab === "profile" ? "active" : ""}">
        <svg width="46" height="46" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="7.5" r="3.6" stroke="currentColor" stroke-width="1.9"/><path d="M5 20v-1c0-3.6 3.1-5.5 7-5.5s7 1.9 7 5.5v1" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>
        <span>Profile</span>
      </div>
    </div>
  `;
}

function renderIpadScoreboardHtml() {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  ${IPAD_BASE_CSS}
  .sb-head { text-align: center; margin-top: 26px; }
  .sb-matchup { font-size: 64px; font-weight: 700; letter-spacing: -0.025em; color: ${colors.text}; }
  .sb-meta { font-size: 36px; color: ${colors.mutedText}; margin-top: 10px; }
  .sb-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 32px;
    margin-top: 8px;
  }
  .sb-card {
    border-radius: 36px;
    padding: 58px 40px 54px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 20px;
  }
  .sb-card.serving {
    background: ${playerTints[0]};
    border: 3.5px solid ${colors.action};
  }
  .sb-card.other {
    background: ${playerTints[1]};
    border: 2px solid ${colors.border};
  }
  .sb-avatar {
    width: 108px;
    height: 108px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.85);
    border: 2px solid rgba(21, 36, 62, 0.08);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 42px;
    font-weight: 700;
  }
  .sb-name { font-size: 52px; font-weight: 700; color: ${colors.text}; }
  .sb-serve-slot {
    height: 44px;
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 34px;
    font-weight: 700;
    color: ${colors.action};
  }
  .sb-dot { width: 14px; height: 14px; border-radius: 999px; background: ${colors.action}; }
  .sb-score {
    font-family: ui-rounded, "SF Pro Rounded", -apple-system, sans-serif;
    font-size: 214px;
    font-weight: 800;
    line-height: 0.96;
    color: ${colors.text};
    margin: 18px 0 12px;
  }
  .sb-add-pill {
    padding: 14px 36px;
    border-radius: 999px;
    font-size: 32px;
    font-weight: 700;
  }
  .sb-controls {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 28px;
  }
  .sb-ctrl-btn {
    background: ${colors.card};
    border: 2px solid ${colors.border};
    border-radius: 999px;
    padding: 28px 34px;
    text-align: center;
  }
  .sb-ctrl-btn.disabled { opacity: 0.56; }
  .sb-ctrl-title { font-size: 38px; font-weight: 700; color: ${colors.text}; }
  .sb-ctrl-sub { font-size: 30px; color: ${colors.mutedText}; margin-top: 6px; }
  .sb-mode-note {
    align-self: center;
    padding: 14px 34px;
    border-radius: 999px;
    background: ${colors.secondary};
    color: ${colors.mutedText};
    font-size: 31px;
    font-weight: 600;
  }
  .sb-rallies {
    background: ${colors.card};
    border: 2px solid ${colors.border};
    border-radius: 32px;
    padding: 36px 44px;
    display: flex;
    flex-direction: column;
    gap: 22px;
  }
  .sb-rallies-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 40px;
    font-weight: 700;
  }
  .sb-rally-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 20px;
    border-top: 1.5px solid #e7edf6;
    font-size: 34px;
  }
  .sb-rally-meta { color: ${colors.mutedText}; font-size: 31px; }
</style></head>
<body>
  ${IPAD_STATUS_BAR}
  <div class="ipad-navbar">
    <div class="ipad-glass-circle">
      <svg width="26" height="40" viewBox="0 0 12 21" fill="none"><path d="M10.5 1.5L1.5 10.5L10.5 19.5" stroke="${colors.text}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </div>
    <div class="ipad-glass-pill">
      <span style="width:14px;height:14px;border-radius:999px;background:${colors.liveText};display:inline-block;"></span>
      <span>Live</span>
      <span style="color:${colors.mutedText};">·</span>
      <span>4:49</span>
    </div>
    <div class="ipad-glass-actions">
      <svg width="38" height="38" viewBox="0 0 24 24" fill="none"><path d="M20 12a8 8 0 1 1-2.34-5.66L20 8.5M20 4v4.5h-4.5" stroke="${colors.action}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <div style="width:1.5px;height:36px;background:${colors.border};"></div>
      <svg width="38" height="38" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9.5" stroke="${colors.action}" stroke-width="1.9"/><circle cx="8.5" cy="12" r="1.4" fill="${colors.action}"/><circle cx="12" cy="12" r="1.4" fill="${colors.action}"/><circle cx="15.5" cy="12" r="1.4" fill="${colors.action}"/></svg>
    </div>
  </div>

  <div class="ipad-body">
    <div class="sb-head">
      <div class="sb-matchup">Maya vs Alex</div>
      <div class="sb-meta">Friday Table Tennis · First to 11 · Win by 2</div>
    </div>

    <div class="sb-grid">
      <div class="sb-card serving">
        <div class="sb-avatar" style="color:${colors.action};">M</div>
        <div class="sb-name">Maya</div>
        <div class="sb-serve-slot"><span class="sb-dot"></span><span>Serves next</span></div>
        <div class="sb-score">8</div>
        <div class="sb-add-pill" style="background:rgba(167, 29, 55, 0.14);color:${colors.chartFirst};">+1 point</div>
      </div>
      <div class="sb-card other">
        <div class="sb-avatar" style="color:${colors.chartSecond};">A</div>
        <div class="sb-name">Alex</div>
        <div class="sb-serve-slot"></div>
        <div class="sb-score">6</div>
        <div class="sb-add-pill" style="background:rgba(28, 69, 135, 0.14);color:${colors.chartSecond};">+1 point</div>
      </div>
    </div>

    <div class="sb-controls">
      <div class="sb-ctrl-btn">
        <div class="sb-ctrl-title">Undo</div>
        <div class="sb-ctrl-sub">Point for Maya</div>
      </div>
      <div class="sb-ctrl-btn disabled">
        <div class="sb-ctrl-title">Redo</div>
        <div class="sb-ctrl-sub">None</div>
      </div>
    </div>

    <div class="sb-mode-note">Tap a player card to add a point</div>

    <div class="sb-rallies">
      <div class="sb-rallies-head">
        <span>Rally history</span>
        <span style="font-size:32px;font-weight:600;color:${colors.mutedText};">14 rallies</span>
      </div>
      <div class="sb-rally-item">
        <span><strong>Rally 14</strong> · Point for Maya</span>
        <span class="sb-rally-meta">8 – 6 · 13:59</span>
      </div>
      <div class="sb-rally-item">
        <span><strong>Rally 13</strong> · Point for Alex</span>
        <span class="sb-rally-meta">7 – 6 · 13:59</span>
      </div>
      <div class="sb-rally-item">
        <span><strong>Rally 12</strong> · Point for Maya</span>
        <span class="sb-rally-meta">7 – 5 · 13:58</span>
      </div>
    </div>
  </div>
  ${renderIpadTabBar("competitions")}
  <div class="ipad-home"></div>
</body></html>`;
}

function renderIpadCourtsideHtml() {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  ${IPAD_BASE_CSS}
  .cs-wrap {
    position: absolute;
    inset: 68px 28px 46px 28px;
    display: flex;
    flex-direction: column;
    gap: 24px;
  }
  .cs-top {
    height: 86px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 4px;
  }
  .cs-top-left { display: flex; align-items: center; gap: 22px; }
  .cs-btn {
    height: 70px;
    padding: 0 30px;
    border-radius: 999px;
    background: ${colors.card};
    border: 1.5px solid ${colors.border};
    box-shadow: 0 4px 14px rgba(21, 36, 62, 0.06);
    display: inline-flex;
    align-items: center;
    gap: 12px;
    font-size: 31px;
    font-weight: 600;
    color: ${colors.text};
  }
  .cs-title { font-size: 32px; font-weight: 500; color: ${colors.mutedText}; }
  .cs-lock {
    height: 70px;
    padding: 0 34px;
    border-radius: 999px;
    background: ${colors.action};
    color: #ffffff;
    display: inline-flex;
    align-items: center;
    gap: 14px;
    font-size: 31px;
    font-weight: 700;
  }
  .cs-cards {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 26px;
  }
  .cs-card {
    flex: 1;
    border-radius: 36px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 26px;
  }
  .cs-card.serving {
    background: ${playerTints[0]};
    border: 5px solid ${colors.action};
  }
  .cs-card.other {
    background: ${playerTints[1]};
    border: 2.5px solid ${colors.border};
  }
  .cs-player-row {
    display: flex;
    align-items: center;
    gap: 20px;
  }
  .cs-avatar {
    width: 74px;
    height: 74px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.88);
    border: 2px solid rgba(21, 36, 62, 0.08);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 31px;
    font-weight: 700;
  }
  .cs-name { font-size: 58px; font-weight: 700; letter-spacing: -0.02em; }
  .cs-serves {
    display: flex;
    align-items: center;
    gap: 14px;
    font-size: 34px;
    font-weight: 700;
    color: ${colors.action};
  }
  .cs-pip { width: 15px; height: 15px; border-radius: 999px; background: ${colors.action}; }
  .cs-score {
    font-family: ui-rounded, "SF Pro Rounded", -apple-system, sans-serif;
    font-size: 276px;
    font-weight: 800;
    line-height: 0.92;
    color: ${colors.header};
    margin: 10px 0;
  }
  .cs-cta {
    padding: 20px 58px;
    border-radius: 999px;
    font-size: 34px;
    font-weight: 700;
    color: #ffffff;
  }
  .cs-bottom {
    height: 92px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 32px;
  }
  .cs-bar {
    height: 80px;
    padding: 0 38px;
    border-radius: 999px;
    background: ${colors.card};
    border: 1.5px solid ${colors.border};
    box-shadow: 0 8px 24px rgba(21, 36, 62, 0.08);
    display: inline-flex;
    align-items: center;
    gap: 34px;
    font-size: 31px;
    font-weight: 600;
    color: ${colors.text};
  }
  .cs-bar-sep { width: 1.5px; height: 34px; background: ${colors.border}; }
  .cs-bar-item { display: inline-flex; align-items: center; gap: 12px; }
  .cs-bar-item.muted { color: #9aa7bc; }
  .cs-last { font-size: 29px; color: ${colors.mutedText}; font-weight: 500; }
</style></head>
<body>
  ${IPAD_STATUS_BAR}
  <div class="cs-wrap">
    <div class="cs-top">
      <div class="cs-top-left">
        <div class="cs-btn">
          <svg width="18" height="28" viewBox="0 0 12 21" fill="none"><path d="M10.5 1.5L1.5 10.5L10.5 19.5" stroke="${colors.text}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <span>Standard</span>
        </div>
        <div class="cs-btn">
          <span style="width:13px;height:13px;border-radius:999px;background:${colors.liveText};display:inline-block;"></span>
          <span>Live · 4:49</span>
        </div>
        <span class="cs-title">Friday Table Tennis · To 11</span>
      </div>
      <div class="cs-lock">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none"><rect x="5" y="11" width="14" height="10" rx="2.5" fill="#fff"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>
        <span>Lock screen</span>
      </div>
    </div>

    <div class="cs-cards">
      <div class="cs-card serving">
        <div class="cs-player-row">
          <div class="cs-avatar" style="color:${colors.action};">M</div>
          <span class="cs-name">Maya</span>
        </div>
        <div class="cs-serves">
          <span class="cs-pip"></span><span class="cs-pip"></span>
          <span>Serves next</span>
        </div>
        <div class="cs-score">8</div>
        <div class="cs-cta" style="background:${colors.action};">+1 point</div>
      </div>
      <div class="cs-card other">
        <div class="cs-player-row">
          <div class="cs-avatar" style="color:${colors.chartSecond};">A</div>
          <span class="cs-name">Alex</span>
        </div>
        <div class="cs-score">6</div>
        <div class="cs-cta" style="background:${colors.chartSecond};">+1 point</div>
      </div>
    </div>

    <div class="cs-bottom">
      <div class="cs-bar">
        <span class="cs-bar-item"><svg width="30" height="30" viewBox="0 0 24 24" fill="none"><path d="M7 16V4m0 0L3 8m4-4l4 4M17 8v12m0 0l4-4m-4 4l-4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" transform="rotate(90 12 12)"/></svg>Swap</span>
        <span class="cs-bar-sep"></span>
        <span class="cs-bar-item"><svg width="30" height="30" viewBox="0 0 24 24" fill="none"><path d="M9 14L4 9l5-5" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>Undo</span>
        <span class="cs-bar-sep"></span>
        <span class="cs-bar-item muted"><svg width="30" height="30" viewBox="0 0 24 24" fill="none"><path d="M15 14l5-5-5-5" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>Redo</span>
      </div>
      <span class="cs-last">Last: Point for Maya</span>
    </div>
  </div>
  <div class="ipad-home"></div>
</body></html>`;
}

function renderIpadCompetitionHtml() {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  ${IPAD_BASE_CSS}
  .comp-top-bar {
    max-width: 1360px;
    margin: 0 auto;
    padding: 12px 44px 10px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .comp-nav-row { display: flex; align-items: center; justify-content: space-between; }
  .comp-back { display: flex; align-items: center; gap: 12px; font-size: 40px; color: ${colors.action}; font-weight: 500; }
  .comp-title { font-size: 74px; font-weight: 700; letter-spacing: -0.025em; }
  .comp-live-row { padding: 34px 42px; display: flex; align-items: center; justify-content: space-between; }
  .comp-names { display: flex; align-items: center; gap: 20px; font-size: 44px; font-weight: 600; }
  .comp-avatars { display: flex; align-items: center; }
  .comp-avatars .ipad-avatar:last-child { margin-left: -22px; border: 4px solid ${colors.card}; }
  .comp-meta { display: flex; align-items: center; gap: 18px; font-size: 34px; color: ${colors.mutedText}; margin-top: 14px; }
  .comp-score { display: flex; align-items: center; gap: 24px; font-family: ui-rounded, "SF Pro Rounded", sans-serif; font-size: 58px; font-weight: 700; }
  .row-title { font-size: 40px; font-weight: 500; color: ${colors.text}; }
  .row-sub { font-size: 32px; color: ${colors.mutedText}; margin-top: 6px; }
  .row-value { font-size: 38px; color: ${colors.mutedText}; }
  .start-btn { display: flex; align-items: center; gap: 20px; font-size: 40px; font-weight: 600; color: ${colors.action}; }
  .roster-left { display: flex; align-items: center; gap: 24px; }
  .org-badge { font-size: 28px; font-weight: 600; padding: 6px 16px; border-radius: 999px; background: ${colors.secondary}; color: ${colors.mutedText}; margin-left: 14px; }
  .hist-right { display: flex; align-items: center; gap: 20px; }
  .hist-score { font-size: 40px; font-weight: 600; }
</style></head>
<body>
  ${IPAD_STATUS_BAR}
  <div class="comp-top-bar">
    <div class="comp-nav-row">
      <div class="comp-back">
        <svg width="26" height="44" viewBox="0 0 12 21" fill="none"><path d="M10.5 1.5L1.5 10.5L10.5 19.5" stroke="${colors.action}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
        <span>Competitions</span>
      </div>
      <span class="ipad-pill ipad-pill-open">Open</span>
    </div>
    <div class="comp-title">Friday Table Tennis</div>
  </div>

  <div class="ipad-body">
    <div>
      <div class="ipad-section-label">Live games</div>
      <div class="ipad-group">
        <div class="comp-live-row">
          <div>
            <div class="comp-names">
              <div class="comp-avatars">
                <div class="ipad-avatar" style="background:${playerTints[0]};color:${colors.action};">M</div>
                <div class="ipad-avatar" style="background:${playerTints[1]};color:${colors.chartSecond};">A</div>
              </div>
              <span>Maya vs Alex</span>
            </div>
            <div class="comp-meta">
              <span class="ipad-pill ipad-pill-live">Live</span>
              <span>First to 11 · Courtside</span>
            </div>
          </div>
          <div class="comp-score"><span>8 – 6</span>${CHEVRON_SVG}</div>
        </div>
      </div>
    </div>

    <div class="ipad-group">
      <div class="ipad-row">
        <span class="row-title">First serve</span>
        <span class="row-value">Alternate</span>
      </div>
      <div class="ipad-row">
        <div class="start-btn">
          <svg width="44" height="44" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10.5" fill="${colors.action}"/><path d="M12 7.5V16.5M7.5 12H16.5" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/></svg>
          <span>Start game</span>
        </div>
        ${CHEVRON_SVG}
      </div>
    </div>

    <div>
      <div class="ipad-section-label">Roster</div>
      <div class="ipad-group">
        <div class="ipad-row">
          <div class="roster-left">
            <div class="ipad-avatar" style="background:${playerTints[0]};color:${colors.action};">M</div>
            <span class="row-title">Maya<span class="org-badge">Organizer</span></span>
          </div>
          <span class="row-value">17 wins</span>
        </div>
        <div class="ipad-row">
          <div class="roster-left">
            <div class="ipad-avatar" style="background:${playerTints[1]};color:${colors.chartSecond};">A</div>
            <span class="row-title">Alex</span>
          </div>
          <span class="row-value">11 wins</span>
        </div>
        <div class="ipad-row">
          <div class="roster-left">
            <div class="ipad-avatar" style="background:${playerTints[2]};color:#5f377f;">S</div>
            <span class="row-title">Sam</span>
          </div>
          <span class="row-value">6 wins</span>
        </div>
        <div class="ipad-row">
          <div class="roster-left">
            <div class="ipad-avatar" style="background:${playerTints[3]};color:${colors.openText};">N</div>
            <span class="row-title">Nina</span>
          </div>
          <span class="row-value">4 wins</span>
        </div>
      </div>
    </div>

    <div>
      <div class="ipad-section-label">Game history</div>
      <div class="ipad-group">
        <div class="ipad-row">
          <div><div class="row-title">Maya vs Alex</div><div class="row-sub">Maya won · Dec 18, 2026</div></div>
          <div class="hist-right"><span class="hist-score">11 – 8</span>${CHEVRON_SVG}</div>
        </div>
        <div class="ipad-row">
          <div><div class="row-title">Maya vs Alex</div><div class="row-sub">Maya won · Dec 17, 2026</div></div>
          <div class="hist-right"><span class="hist-score">11 – 6</span>${CHEVRON_SVG}</div>
        </div>
      </div>
    </div>
  </div>
  ${renderIpadTabBar("competitions")}
  <div class="ipad-home"></div>
</body></html>`;
}

function renderIpadStatsHtml() {
  const weeks = [
    { label: "Nov 9", v: 2, o: 2 },
    { label: "Nov 16", v: 3, o: 1 },
    { label: "Nov 23", v: 2, o: 3 },
    { label: "Nov 30", v: 3, o: 2 },
    { label: "Dec 7", v: 3, o: 2 },
    { label: "Dec 14", v: 4, o: 1 },
  ];
  const chartW = 1140;
  const chartH = 340;
  const plotL = 64;
  const plotR = 1116;
  const plotT = 20;
  const plotB = 278;
  const plotH = plotB - plotT;
  const stepX = (plotR - plotL) / weeks.length;

  const gridLines = [0, 1, 2, 3, 4]
    .map((tick) => {
      const y = plotB - (tick / 4) * plotH;
      return `
        <line x1="${plotL}" y1="${y}" x2="${plotR}" y2="${y}" stroke="${colors.chartGrid}" stroke-width="2.2" ${tick > 0 ? 'stroke-dasharray="7 9"' : ""}/>
        <text x="${plotL - 20}" y="${y + 10}" text-anchor="end" font-size="28" fill="${colors.chartAxis}">${tick}</text>
      `;
    })
    .join("");

  const bars = weeks
    .map((w, i) => {
      const cx = plotL + stepX * (i + 0.5);
      const barW = 48;
      const gap = 12;
      const hV = (w.v / 4) * plotH;
      const hO = (w.o / 4) * plotH;
      return `
        <rect x="${cx - barW - gap / 2}" y="${plotB - hV}" width="${barW}" height="${hV}" rx="9" fill="${colors.chartFirst}"/>
        <rect x="${cx + gap / 2}" y="${plotB - hO}" width="${barW}" height="${hO}" rx="9" fill="${colors.chartSecond}"/>
        <text x="${cx}" y="${plotB + 44}" text-anchor="middle" font-size="28" fill="${colors.chartAxis}">${w.label}</text>
      `;
    })
    .join("");

  const formChips = ["W", "W", "W", "W", "L", "W", "L", "W", "W", "L"]
    .map((r) => {
      const won = r === "W";
      return `<span class="form-chip" style="background:${won ? colors.open : colors.abandoned};color:${won ? colors.openText : colors.abandonedText};">${r}</span>`;
    })
    .join("");

  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  ${IPAD_BASE_CSS}
  .stats-nav {
    max-width: 1360px;
    margin: 0 auto;
    padding: 16px 44px 8px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .stats-title { font-size: 68px; font-weight: 700; letter-spacing: -0.025em; }
  .h2h-cards { padding: 30px; display: grid; grid-template-columns: 1fr 1fr; gap: 26px; }
  .h2h-card { padding: 34px 38px; border-radius: 28px; display: flex; flex-direction: column; gap: 12px; }
  .h2h-name { font-size: 38px; font-weight: 600; }
  .h2h-wins { font-family: ui-rounded, "SF Pro Rounded", sans-serif; font-size: 68px; font-weight: 700; line-height: 1.05; }
  .h2h-stat { font-size: 32px; color: ${colors.text}; }
  .h2h-foot { font-size: 30px; color: ${colors.mutedText}; margin-top: 2px; }
  .form-block { padding: 30px 42px 34px; display: flex; align-items: center; justify-content: space-between; gap: 24px; }
  .form-title { font-size: 36px; font-weight: 600; }
  .form-row { display: flex; gap: 14px; }
  .form-chip { width: 70px; height: 70px; border-radius: 18px; display: flex; align-items: center; justify-content: center; font-size: 31px; font-weight: 700; }
  .trends-box { padding: 34px 42px 38px; display: flex; flex-direction: column; gap: 22px; }
  .trends-top { display: flex; align-items: center; justify-content: space-between; gap: 24px; }
  .segmented { display: grid; grid-template-columns: 1fr 1fr; width: 420px; background: #e6ecf5; padding: 6px; border-radius: 20px; }
  .seg-item { text-align: center; padding: 12px 0; border-radius: 15px; font-size: 32px; font-weight: 600; color: ${colors.mutedText}; }
  .seg-item.active { background: ${colors.card}; color: ${colors.text}; box-shadow: 0 3px 10px rgba(21, 36, 62, 0.1); }
  .trend-legend { display: flex; align-items: center; gap: 34px; font-size: 32px; font-weight: 600; }
  .legend-dot { width: 20px; height: 20px; border-radius: 5px; display: inline-block; margin-right: 10px; vertical-align: -2px; }
  .trend-sub { font-size: 30px; color: ${colors.chartAxis}; }
  .finished-row { display: flex; align-items: center; gap: 26px; width: 100%; }
  .fin-score { font-size: 40px; font-weight: 700; }
  .fin-date { font-size: 32px; color: ${colors.mutedText}; margin-left: auto; }
</style></head>
<body>
  ${IPAD_STATUS_BAR}
  <div class="stats-nav">
    <div class="stats-title" style="display:flex;align-items:center;gap:18px;">
      <svg width="24" height="40" viewBox="0 0 12 21" fill="none"><path d="M10.5 1.5L1.5 10.5L10.5 19.5" stroke="${colors.action}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
      Head-to-head
    </div>
    <div class="ipad-glass-pill" style="font-weight:600;font-size:32px;">
      <span style="color:${colors.mutedText};font-weight:500;">Opponent:</span>
      <span>Alex</span>
      <svg width="24" height="24" viewBox="0 0 16 16" fill="none"><path d="M4.5 6L8 2.5L11.5 6M4.5 10L8 13.5L11.5 10" stroke="#75849a" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </div>
  </div>

  <div class="ipad-body" style="gap:32px;">
    <div>
      <div class="ipad-section-label">Head-to-head</div>
      <div class="ipad-group">
        <div class="h2h-cards">
          <div class="h2h-card" style="background:${playerTints[0]};">
            <div class="h2h-name">Maya (you)</div>
            <div class="h2h-wins" style="color:${colors.chartFirst};">17 wins</div>
            <div class="h2h-stat">269 points · 52.0% point share</div>
            <div class="h2h-foot">Longest streak 4</div>
          </div>
          <div class="h2h-card" style="background:${playerTints[1]};">
            <div class="h2h-name">Alex</div>
            <div class="h2h-wins" style="color:${colors.chartSecond};">11 wins</div>
            <div class="h2h-stat">248 points · 48.0% point share</div>
            <div class="h2h-foot">Longest streak 3</div>
          </div>
        </div>
        <div class="ipad-row">
          <span style="font-size:36px;font-weight:500;">Current win streak</span>
          <span style="font-size:36px;color:${colors.mutedText};">Maya · 4</span>
        </div>
        <div class="ipad-row" style="display:block;padding:0;">
          <div class="form-block">
            <div class="form-title">Recent form</div>
            <div class="form-row">${formChips}</div>
          </div>
        </div>
      </div>
    </div>

    <div>
      <div class="ipad-section-label">Trends</div>
      <div class="ipad-group">
        <div class="trends-box">
          <div class="trends-top">
            <div class="trend-legend">
              <span style="color:${colors.chartFirst};"><span class="legend-dot" style="background:${colors.chartFirst};"></span>Maya 17 wins</span>
              <span style="color:${colors.chartSecond};"><span class="legend-dot" style="background:${colors.chartSecond};"></span>Alex 11 wins</span>
            </div>
            <div class="segmented">
              <div class="seg-item active">By week</div>
              <div class="seg-item">By month</div>
            </div>
          </div>
          <svg width="${chartW}" height="${chartH}" viewBox="0 0 ${chartW} ${chartH}" style="width:100%;height:auto;display:block;">
            ${gridLines}
            ${bars}
          </svg>
          <div class="trend-sub">28 games · Dec 14: Maya 4 wins · Alex 1 win</div>
        </div>
      </div>
    </div>

    <div>
      <div class="ipad-section-label">Finished games</div>
      <div class="ipad-group">
        <div class="ipad-row">
          <div class="finished-row">
            <span class="ipad-pill ipad-pill-open">Win</span>
            <span class="fin-score">11 – 8</span>
            <span style="font-size:32px;color:${colors.mutedText};">Friday Table Tennis</span>
            <span class="fin-date">Dec 18</span>
            ${CHEVRON_SVG}
          </div>
        </div>
      </div>
    </div>
  </div>
  ${renderIpadTabBar("profile")}
  <div class="ipad-home"></div>
</body></html>`;
}

function renderIpadProfileHtml() {
  const formChips = ["W", "W", "W", "W", "L"]
    .map((r) => {
      const won = r === "W";
      return `<span class="form-chip" style="background:${won ? colors.open : colors.abandoned};color:${won ? colors.openText : colors.abandonedText};">${r}</span>`;
    })
    .join("");

  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  ${IPAD_BASE_CSS}
  .prof-nav {
    max-width: 1360px;
    margin: 0 auto;
    padding: 16px 44px 8px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .prof-title { font-size: 68px; font-weight: 700; letter-spacing: -0.025em; }
  .prof-edit {
    padding: 14px 30px;
    border-radius: 999px;
    background: ${colors.card};
    border: 1.5px solid ${colors.border};
    font-size: 30px;
    font-weight: 600;
    color: ${colors.action};
  }
  .id-card {
    padding: 28px 34px;
    display: flex;
    align-items: center;
    gap: 24px;
  }
  .avatar-lg {
    width: 108px;
    height: 108px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 40px;
    font-weight: 700;
    background: ${playerTints[0]};
    color: ${colors.action};
    border: 2px solid ${colors.border};
  }
  .avatar-sm {
    width: 72px;
    height: 72px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 28px;
    font-weight: 700;
    background: ${colors.softSurface};
    color: ${colors.text};
    border: 1.5px solid ${colors.border};
  }
  .stats-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 14px;
  }
  .stats-link { font-size: 30px; font-weight: 600; color: ${colors.action}; }
  .kpi-row {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    padding: 30px 24px;
    border-bottom: 1.5px solid ${colors.border};
  }
  .kpi {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    border-right: 1.5px solid ${colors.border};
  }
  .kpi:last-child { border-right: none; }
  .kpi-val {
    font-family: ui-rounded, "SF Pro Rounded", sans-serif;
    font-size: 56px;
    font-weight: 700;
    color: ${colors.text};
  }
  .kpi-lbl { font-size: 26px; color: ${colors.mutedText}; }
  .stat-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 26px 34px;
    border-bottom: 1.5px solid ${colors.border};
    font-size: 32px;
  }
  .stat-row:last-child { border-bottom: none; }
  .form-chips { display: flex; gap: 12px; }
  .form-chip {
    width: 52px;
    height: 52px;
    border-radius: 14px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 26px;
    font-weight: 700;
  }
  .friend-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 22px 34px;
    border-bottom: 1.5px solid ${colors.border};
  }
  .friend-row:last-child { border-bottom: none; }
  .friend-left { display: flex; align-items: center; gap: 22px; font-size: 32px; font-weight: 600; }
  .friend-tag { font-size: 28px; color: ${colors.mutedText}; }
</style></head><body>
  ${IPAD_STATUS_BAR}
  <div class="prof-nav">
    <div class="prof-title">My Profile</div>
    <div class="prof-edit">Edit</div>
  </div>

  <div class="ipad-content" style="padding-top:16px;gap:34px;">
    <div class="ipad-group">
      <div class="id-card">
        <div class="avatar-lg">M</div>
        <div style="flex:1;">
          <div style="font-size:40px;font-weight:700;">Maya</div>
          <div style="font-size:30px;color:${colors.mutedText};margin-top:4px;">Table tennis</div>
        </div>
        ${CHEVRON_SVG}
      </div>
    </div>

    <div>
      <div class="stats-head">
        <div class="ipad-section-label" style="margin:0;">Table tennis statistics</div>
        <div class="stats-link">Head-to-head &rsaquo;</div>
      </div>
      <div class="ipad-group">
        <div class="kpi-row">
          <div class="kpi"><span class="kpi-val">17</span><span class="kpi-lbl">Wins</span></div>
          <div class="kpi"><span class="kpi-val">11</span><span class="kpi-lbl">Losses</span></div>
          <div class="kpi"><span class="kpi-val">61%</span><span class="kpi-lbl">Win rate</span></div>
        </div>
        <div class="stat-row">
          <span style="color:${colors.mutedText};">Current streak</span>
          <strong>4 wins</strong>
        </div>
        <div class="stat-row">
          <span style="color:${colors.mutedText};">Recent form</span>
          <div class="form-chips">${formChips}</div>
        </div>
      </div>
    </div>

    <div>
      <div class="stats-head">
        <div class="ipad-section-label" style="margin:0;">Friends</div>
        <div class="stats-link">See all (3)</div>
      </div>
      <div class="ipad-group">
        <div class="friend-row">
          <div class="friend-left"><span class="avatar-sm">A</span>Alex</div>
          <span class="friend-tag">Friends</span>
        </div>
        <div class="friend-row">
          <div class="friend-left"><span class="avatar-sm">N</span>Nina</div>
          <span class="friend-tag">Friends</span>
        </div>
        <div class="friend-row">
          <div class="friend-left"><span class="avatar-sm" style="width:56px;height:56px;font-size:22px;">S</span><span style="font-weight:500;color:${colors.mutedText};">+1 other friend</span></div>
        </div>
      </div>
    </div>

    <div>
      <div class="ipad-section-label">Settings</div>
      <div class="ipad-group">
        <div class="stat-row">
          <span>Language</span>
          <span style="color:${colors.mutedText};">English &rsaquo;</span>
        </div>
        <div class="stat-row">
          <span>Live Activities</span>
          <span style="color:${colors.mutedText};">Off on Apple Watch &rsaquo;</span>
        </div>
      </div>
    </div>
  </div>
  ${renderIpadTabBar("profile")}
  <div class="ipad-home"></div>
</body></html>`;
}

function renderIpadProgressionHtml() {
  const rallies = [
    [1, 0],
    [1, 1],
    [2, 1],
    [2, 2],
    [2, 3],
    [2, 4],
    [3, 4],
    [3, 5],
    [4, 5],
    [5, 5],
    [6, 5],
    [6, 6],
    [7, 6],
    [7, 7],
    [8, 7],
    [8, 8],
    [9, 8],
    [10, 8],
    [11, 8],
  ];
  const selectedRally = 17;
  const chartW = 1140;
  const chartH = 430;
  const plotL = 72;
  const plotR = 1116;
  const plotT = 24;
  const plotB = 368;
  const midY = (plotT + plotB) / 2;
  const halfH = (plotB - plotT) / 2;
  const limit = 3;
  const stepX = (plotR - plotL) / rallies.length;

  const yTicks = [3, 2, 1, 0, -1, -2, -3]
    .map((tick) => {
      const y = midY - (tick / limit) * halfH;
      const label = tick > 0 ? `+${tick}` : String(tick);
      return `
        <line x1="${plotL}" y1="${y}" x2="${plotR}" y2="${y}" stroke="${tick === 0 ? colors.chartTie : colors.chartGrid}" stroke-width="${tick === 0 ? 3 : 2}" ${tick === 0 ? "" : 'stroke-dasharray="7 9"'}/>
        <text x="${plotL - 18}" y="${y + 10}" text-anchor="end" font-size="27" fill="${colors.chartAxis}">${label}</text>
      `;
    })
    .join("");

  const xLabels = [1, 5, 10, 15, 19]
    .map((n) => {
      const cx = plotL + stepX * (n - 0.5);
      return `<text x="${cx}" y="${plotB + 46}" text-anchor="middle" font-size="27" fill="${colors.chartAxis}">${n}</text>`;
    })
    .join("");

  const selX = plotL + stepX * (selectedRally - 1);
  const selHighlight = `<rect x="${selX}" y="${plotT}" width="${stepX}" height="${plotB - plotT}" fill="${colors.chartSelection}" rx="6"/>`;

  const bars = rallies
    .map(([v, o], idx) => {
      const margin = v - o;
      const cx = plotL + stepX * (idx + 0.5);
      const barW = stepX * 0.64;
      if (margin === 0) {
        return `<circle cx="${cx}" cy="${midY}" r="9" fill="${colors.chartTie}"/>`;
      }
      const h = (Math.abs(margin) / limit) * halfH;
      const y = margin > 0 ? midY - h : midY;
      const fill = margin > 0 ? colors.chartFirst : colors.chartSecond;
      return `<rect x="${cx - barW / 2}" y="${y}" width="${barW}" height="${h}" rx="6" fill="${fill}"/>`;
    })
    .join("");

  const selMargin =
    rallies[selectedRally - 1][0] - rallies[selectedRally - 1][1];
  const selDot = `<circle cx="${plotL + stepX * (selectedRally - 0.5)}" cy="${midY - (selMargin / limit) * halfH}" r="13" fill="${colors.chartFirst}" stroke="#fff" stroke-width="4"/>`;

  const moments = [
    { rally: 8, label: "Alex’s biggest lead", v: 3, o: 5 },
    { rally: 10, label: "Level again", v: 5, o: 5 },
    { rally: 16, label: "Last tie", v: 8, o: 8 },
    {
      rally: 17,
      label: "Maya took the final lead",
      v: 9,
      o: 8,
      selected: true,
    },
    { rally: 19, label: "Maya won", v: 11, o: 8 },
  ];

  const momentRows = moments
    .map(
      (m) => `
      <div class="moment-row ${m.selected ? "selected" : ""}">
        <div>
          <div class="moment-rally">Rally ${m.rally}</div>
          <div class="moment-label">${m.label}</div>
        </div>
        <div class="moment-chips">
          <span class="score-chip" style="background:${playerTints[0]};color:${colors.chartFirst};">${m.v}</span>
          <span class="score-chip" style="background:${playerTints[1]};color:${colors.chartSecond};">${m.o}</span>
        </div>
      </div>
    `,
    )
    .join("");

  const sliderPct = ((selectedRally - 1) / (rallies.length - 1)) * 100;

  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  ${IPAD_BASE_CSS}
  .prog-nav {
    max-width: 1360px;
    margin: 0 auto;
    padding: 16px 44px 10px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .prog-back { display: flex; align-items: center; gap: 10px; font-size: 38px; color: ${colors.action}; font-weight: 500; }
  .prog-nav-title { font-size: 40px; font-weight: 600; }
  .prog-card {
    background: ${colors.card};
    border: 1.5px solid rgba(215, 224, 238, 0.72);
    border-radius: 34px;
    padding: 40px 44px;
    display: flex;
    flex-direction: column;
    gap: 26px;
  }
  .prog-title { font-size: 56px; font-weight: 700; letter-spacing: -0.02em; }
  .prog-sub { font-size: 34px; color: ${colors.mutedText}; margin-top: 6px; }
  .inspect-box {
    background: ${colors.secondary};
    border-radius: 26px;
    padding: 28px 34px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .inspect-rally { font-size: 30px; font-weight: 600; color: ${colors.chartAxis}; }
  .inspect-score { font-size: 48px; font-weight: 700; display: flex; gap: 16px; align-items: baseline; margin-top: 6px; }
  .inspect-event { font-size: 32px; color: ${colors.chartAxis}; font-weight: 500; }
  .axis-tag { font-size: 30px; font-weight: 600; }
  .chart-foot { display: flex; justify-content: space-between; align-items: baseline; }
  .slider-head { display: flex; justify-content: space-between; font-size: 36px; font-weight: 600; }
  .slider-track { position: relative; height: 11px; border-radius: 999px; background: #dbe3f0; margin: 22px 0 14px; }
  .slider-fill { position: absolute; left: 0; top: 0; bottom: 0; width: ${sliderPct}%; border-radius: 999px; background: ${colors.chartFirst}; }
  .slider-thumb { position: absolute; left: ${sliderPct}%; top: 50%; transform: translate(-50%, -50%); width: 62px; height: 62px; border-radius: 999px; background: #ffffff; box-shadow: 0 6px 20px rgba(21, 36, 62, 0.22); }
  .moments-head { font-size: 38px; font-weight: 600; }
  .moments-list { display: flex; flex-direction: column; gap: 10px; }
  .moment-row { display: flex; align-items: center; justify-content: space-between; padding: 18px 24px; border-radius: 22px; }
  .moment-row.selected { background: ${colors.chartSelection}; }
  .moment-rally { font-size: 29px; color: ${colors.chartAxis}; }
  .moment-label { font-size: 35px; font-weight: 500; margin-top: 2px; }
  .moment-row.selected .moment-label { font-weight: 600; }
  .moment-chips { display: flex; gap: 12px; }
  .score-chip { min-width: 64px; height: 60px; padding: 0 14px; border-radius: 15px; display: flex; align-items: center; justify-content: center; font-size: 34px; font-weight: 700; }
</style></head>
<body>
  ${IPAD_STATUS_BAR}
  <div class="prog-nav">
    <div class="prog-back">
      <svg width="24" height="40" viewBox="0 0 12 21" fill="none"><path d="M10.5 1.5L1.5 10.5L10.5 19.5" stroke="${colors.action}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <span>Head-to-head</span>
    </div>
    <div class="prog-nav-title">Game progression</div>
    <div style="width:120px;"></div>
  </div>

  <div class="ipad-body" style="gap:28px;">
    <div style="padding:0 12px;">
      <div class="prog-title">Maya 11 – 8 Alex</div>
      <div class="prog-sub">Maya won · Friday Table Tennis · Dec 18, 2026</div>
    </div>

    <div class="prog-card">
      <div class="inspect-box">
        <div>
          <div class="inspect-rally">Rally 17 of 19</div>
          <div class="inspect-score">
            <span style="color:${colors.chartFirst};">Maya 9</span>
            <span style="color:${colors.chartAxis};">–</span>
            <span style="color:${colors.chartSecond};">8 Alex</span>
          </div>
        </div>
        <div class="inspect-event">Maya scored · Final lead established</div>
      </div>

      <div class="axis-tag" style="color:${colors.chartFirst};">Maya ahead</div>
      <svg width="${chartW}" height="${chartH}" viewBox="0 0 ${chartW} ${chartH}" style="width:100%;height:auto;display:block;">
        ${selHighlight}
        ${yTicks}
        ${bars}
        ${selDot}
        ${xLabels}
      </svg>
      <div class="chart-foot">
        <span class="axis-tag" style="color:${colors.chartSecond};">Alex ahead</span>
        <span style="font-size:29px;color:${colors.chartAxis};">Dots mark ties · Rally</span>
      </div>

      <div>
        <div class="slider-head">
          <span>Inspect rally</span>
          <span style="color:${colors.chartAxis};font-weight:500;">17 / 19</span>
        </div>
        <div class="slider-track">
          <div class="slider-fill"></div>
          <div class="slider-thumb"></div>
        </div>
      </div>

      <div class="moments-head">Key moments</div>
      <div class="moments-list">${momentRows}</div>
    </div>
  </div>
  <div class="ipad-home"></div>
</body></html>`;
}

// ---------------------------------------------------------------------------
// Android Tablet Material 3 UI HTML Templates (1600 x 1000, landscape 16:10)
// ---------------------------------------------------------------------------

const ANDROID_TABLET_CHROME = `
  <div class="at-status">
    <span class="at-time">14:00</span>
    <div class="at-status-right">
      <svg width="24" height="18" viewBox="0 0 16 12" fill="none">
        <path d="M8 9.7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Z" fill="#49576e"/>
        <path d="M4.6 7.5a4.8 4.8 0 0 1 6.8 0" stroke="#49576e" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M1.8 4.6a8.8 8.8 0 0 1 12.4 0" stroke="#49576e" stroke-width="1.6" stroke-linecap="round"/>
      </svg>
      <svg width="16" height="22" viewBox="0 0 12 18" fill="none">
        <rect x="4" y="0.8" width="4" height="2" rx="0.6" fill="#49576e"/>
        <rect x="1.5" y="2.8" width="9" height="14" rx="1.6" fill="#49576e"/>
      </svg>
    </div>
  </div>
`;

const ANDROID_TABLET_TASKBAR = `
  <div class="at-taskbar">
    <div class="at-nav-btns">
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M14 4L5.5 10L14 16V4Z" fill="#49576e"/></svg>
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><circle cx="9" cy="9" r="7" fill="#49576e"/></svg>
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><rect x="2.5" y="2.5" width="13" height="13" rx="2.5" fill="#49576e"/></svg>
    </div>
  </div>
`;

const ANDROID_TABLET_BASE_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1600px;
    height: 1000px;
    overflow: hidden;
    position: relative;
    background: ${colors.panel};
    color: ${colors.text};
    font-family: "Plus Jakarta Sans", Roboto, -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif;
    -webkit-font-smoothing: antialiased;
    font-variant-numeric: tabular-nums;
  }
  .at-status {
    height: 44px;
    padding: 0 32px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 18px;
    font-weight: 600;
    color: #49576e;
  }
  .at-status-right { display: flex; align-items: center; gap: 12px; }
  .at-taskbar {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 52px;
    padding: 0 48px;
    background: rgba(246, 249, 254, 0.96);
    border-top: 1px solid #e1e8f3;
    display: flex;
    align-items: center;
    justify-content: flex-end;
  }
  .at-nav-btns { display: flex; align-items: center; gap: 52px; }
  .at-pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 6px 16px;
    border-radius: 999px;
    font-size: 18px;
    font-weight: 700;
  }
  .at-pill-live { background: ${colors.live}; color: ${colors.liveText}; }
  .at-pill-open { background: ${colors.open}; color: ${colors.openText}; }
  .at-avatar {
    width: 48px;
    height: 48px;
    border-radius: 999px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 20px;
    font-weight: 700;
    flex-shrink: 0;
  }
  .at-card {
    background: ${colors.card};
    border: 1.5px solid ${colors.border};
    border-radius: 24px;
  }
`;

function renderAndroidTabletScoreboardHtml() {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  ${ANDROID_TABLET_BASE_CSS}
  .topbar {
    height: 76px;
    padding: 0 40px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .live-chip {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    padding: 8px 18px 8px 10px;
    border-radius: 999px;
    background: ${colors.card};
    border: 1.5px solid ${colors.border};
    font-size: 21px;
    font-weight: 700;
  }
  .live-inner {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 5px 14px;
    border-radius: 999px;
    background: ${colors.live};
    color: ${colors.liveText};
    font-size: 18px;
  }
  .main {
    max-width: 1180px;
    margin: 0 auto;
    padding: 6px 32px 0;
    display: flex;
    flex-direction: column;
    gap: 22px;
  }
  .match-head { text-align: center; }
  .match-title { font-size: 40px; font-weight: 700; letter-spacing: -0.02em; }
  .match-sub { font-size: 21px; color: ${colors.mutedText}; margin-top: 4px; }
  .cards { display: grid; grid-template-columns: 1fr 1fr; gap: 26px; }
  .pcard {
    border-radius: 28px;
    padding: 34px 28px 32px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }
  .pcard.serving { background: ${playerTints[0]}; border: 2.5px solid ${colors.action}; }
  .pcard.other { background: ${playerTints[1]}; border: 1.5px solid ${colors.border}; }
  .p-avatar {
    width: 66px;
    height: 66px;
    border-radius: 999px;
    background: #fff;
    border: 1.5px solid rgba(21, 36, 62, 0.08);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 26px;
    font-weight: 700;
  }
  .p-name { font-size: 32px; font-weight: 700; }
  .p-serve { height: 28px; display: flex; align-items: center; gap: 8px; font-size: 20px; font-weight: 700; color: ${colors.action}; }
  .p-score {
    font-size: 132px;
    font-weight: 800;
    line-height: 0.94;
    color: ${colors.header};
    margin: 8px 0 6px;
  }
  .p-add { padding: 8px 24px; border-radius: 999px; font-size: 19px; font-weight: 700; }
  .controls { display: grid; grid-template-columns: 1fr 1fr; gap: 22px; }
  .ctrl {
    background: ${colors.card};
    border: 1.5px solid ${colors.border};
    border-radius: 999px;
    padding: 16px 24px;
    text-align: center;
  }
  .ctrl.disabled { opacity: 0.55; }
  .ctrl-t { font-size: 23px; font-weight: 700; }
  .ctrl-s { font-size: 18px; color: ${colors.mutedText}; margin-top: 2px; }
  .history-strip {
    background: ${colors.card};
    border: 1.5px solid ${colors.border};
    border-radius: 22px;
    padding: 20px 28px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 22px;
    font-weight: 700;
  }
</style></head>
<body>
  ${ANDROID_TABLET_CHROME}
  <div class="topbar">
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none"><path d="M19 12H5M12 19l-7-7 7-7" stroke="${colors.text}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
    <div class="live-chip">
      <span class="live-inner"><span style="width:9px;height:9px;border-radius:999px;background:${colors.liveText};display:inline-block;"></span>Live</span>
      <span>04:49</span>
    </div>
    <div style="display:flex;align-items:center;gap:24px;">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none"><path d="M20 12a8 8 0 1 1-2.34-5.66L20 8.5M20 4v4.5h-4.5" stroke="${colors.text}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="5.5" r="1.8" fill="${colors.text}"/><circle cx="12" cy="12" r="1.8" fill="${colors.text}"/><circle cx="12" cy="18.5" r="1.8" fill="${colors.text}"/></svg>
    </div>
  </div>

  <div class="main">
    <div class="match-head">
      <div class="match-title">Maya vs Alex</div>
      <div class="match-sub">Friday Table Tennis · First to 11 · Win by 2</div>
    </div>

    <div class="cards">
      <div class="pcard serving">
        <div class="p-avatar" style="color:${colors.action};">M</div>
        <div class="p-name">Maya</div>
        <div class="p-serve"><span style="width:9px;height:9px;border-radius:999px;background:${colors.action};display:inline-block;"></span>Serves next</div>
        <div class="p-score">8</div>
        <div class="p-add" style="background:rgba(167, 29, 55, 0.14);color:${colors.chartFirst};">+1 point</div>
      </div>
      <div class="pcard other">
        <div class="p-avatar" style="color:${colors.chartSecond};">A</div>
        <div class="p-name">Alex</div>
        <div class="p-serve"></div>
        <div class="p-score">6</div>
        <div class="p-add" style="background:rgba(28, 69, 135, 0.14);color:${colors.chartSecond};">+1 point</div>
      </div>
    </div>

    <div class="controls">
      <div class="ctrl"><div class="ctrl-t">Undo</div><div class="ctrl-s">Point for Maya</div></div>
      <div class="ctrl disabled"><div class="ctrl-t">Redo</div><div class="ctrl-s">None</div></div>
    </div>

    <div class="history-strip">
      <span>Rally history <span style="font-weight:500;color:${colors.mutedText};margin-left:14px;">Last: Rally 14 · Point for Maya (8 – 6)</span></span>
      <span style="color:${colors.action};">Show</span>
    </div>
  </div>
  ${ANDROID_TABLET_TASKBAR}
</body></html>`;
}

function renderAndroidTabletCourtsideHtml() {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  ${ANDROID_TABLET_BASE_CSS}
  .cs-wrap {
    position: absolute;
    inset: 44px 26px 56px 26px;
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .cs-top {
    height: 68px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .cs-top-left { display: flex; align-items: center; gap: 16px; }
  .cs-pill {
    height: 54px;
    padding: 0 22px;
    border-radius: 999px;
    background: ${colors.card};
    border: 1.5px solid ${colors.border};
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-size: 20px;
    font-weight: 700;
    color: ${colors.text};
  }
  .cs-live-tag {
    padding: 4px 12px;
    border-radius: 999px;
    background: ${colors.live};
    color: ${colors.liveText};
    font-size: 18px;
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }
  .cs-meta { font-size: 20px; color: ${colors.mutedText}; font-weight: 500; }
  .cs-lock {
    height: 56px;
    padding: 0 28px;
    border-radius: 999px;
    background: ${colors.action};
    color: #ffffff;
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-size: 21px;
    font-weight: 700;
  }
  .cs-split { flex: 1; display: grid; grid-template-columns: 1fr 1fr; gap: 22px; }
  .cs-half {
    border-radius: 30px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 20px;
  }
  .cs-half.serving { background: ${playerTints[0]}; border: 4px solid ${colors.action}; }
  .cs-half.other { background: ${playerTints[1]}; border: 2px solid ${colors.border}; }
  .cs-head { display: flex; align-items: center; gap: 16px; }
  .cs-av {
    width: 58px;
    height: 58px;
    border-radius: 999px;
    background: #ffffff;
    border: 1.5px solid rgba(21, 36, 62, 0.08);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 23px;
    font-weight: 700;
  }
  .cs-name { font-size: 46px; font-weight: 700; letter-spacing: -0.02em; }
  .cs-serves { height: 32px; display: flex; align-items: center; gap: 10px; font-size: 22px; font-weight: 700; color: ${colors.action}; }
  .cs-pip { width: 11px; height: 11px; border-radius: 999px; background: ${colors.action}; }
  .cs-score {
    font-size: 236px;
    font-weight: 800;
    line-height: 0.9;
    color: ${colors.header};
    margin: 6px 0;
  }
  .cs-cta {
    padding: 15px 46px;
    border-radius: 999px;
    font-size: 24px;
    font-weight: 700;
    color: #ffffff;
  }
  .cs-bottom { height: 74px; display: flex; align-items: center; justify-content: center; gap: 24px; }
  .cs-bar {
    height: 62px;
    padding: 0 30px;
    border-radius: 999px;
    background: ${colors.card};
    border: 1.5px solid ${colors.border};
    box-shadow: 0 6px 18px rgba(21, 36, 62, 0.08);
    display: inline-flex;
    align-items: center;
    gap: 26px;
    font-size: 21px;
    font-weight: 600;
  }
  .cs-sep { width: 1.5px; height: 26px; background: ${colors.border}; }
  .cs-last { font-size: 20px; color: ${colors.mutedText}; font-weight: 500; }
</style></head>
<body>
  ${ANDROID_TABLET_CHROME}
  <div class="cs-wrap">
    <div class="cs-top">
      <div class="cs-top-left">
        <div class="cs-pill">‹ Standard</div>
        <div class="cs-pill" style="padding-left:10px;">
          <span class="cs-live-tag"><span style="width:9px;height:9px;border-radius:999px;background:${colors.liveText};display:inline-block;"></span>Live</span>
          <span>04:49</span>
        </div>
        <span class="cs-meta">Friday Table Tennis · To 11</span>
      </div>
      <div class="cs-lock">Lock screen</div>
    </div>

    <div class="cs-split">
      <div class="cs-half serving">
        <div class="cs-head">
          <div class="cs-av" style="color:${colors.action};">M</div>
          <span class="cs-name">Maya</span>
        </div>
        <div class="cs-serves"><span class="cs-pip"></span><span class="cs-pip"></span><span>Serves next</span></div>
        <div class="cs-score">8</div>
        <div class="cs-cta" style="background:${colors.action};">+1 point</div>
      </div>
      <div class="cs-half other">
        <div class="cs-head">
          <div class="cs-av" style="color:${colors.chartSecond};">A</div>
          <span class="cs-name">Alex</span>
        </div>
        <div class="cs-serves"></div>
        <div class="cs-score">6</div>
        <div class="cs-cta" style="background:${colors.chartSecond};">+1 point</div>
      </div>
    </div>

    <div class="cs-bottom">
      <div class="cs-bar">
        <span style="display:inline-flex;align-items:center;gap:8px;"><svg width="21" height="21" viewBox="0 0 24 24" fill="none"><path d="M7 16V4m0 0L3 8m4-4l4 4M17 8v12m0 0l4-4m-4 4l-4-4" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" transform="rotate(90 12 12)"/></svg>Swap</span>
        <span class="cs-sep"></span>
        <span style="display:inline-flex;align-items:center;gap:8px;"><svg width="21" height="21" viewBox="0 0 24 24" fill="none"><path d="M9 14L4 9l5-5" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>Undo</span>
        <span class="cs-sep"></span>
        <span style="display:inline-flex;align-items:center;gap:8px;color:#9aa7bc;"><svg width="21" height="21" viewBox="0 0 24 24" fill="none"><path d="M15 14l5-5-5-5" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>Redo</span>
      </div>
      <span class="cs-last">Last: Point for Maya</span>
    </div>
  </div>
  ${ANDROID_TABLET_TASKBAR}
</body></html>`;
}

function renderAndroidTabletCompetitionHtml() {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  ${ANDROID_TABLET_BASE_CSS}
  .topbar {
    height: 82px;
    padding: 0 46px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .topbar-left { display: flex; align-items: center; gap: 22px; }
  .topbar-title { font-size: 38px; font-weight: 700; letter-spacing: -0.02em; }
  .grid {
    padding: 12px 46px 0;
    display: grid;
    grid-template-columns: 1.05fr 0.95fr;
    gap: 32px;
  }
  .col { display: flex; flex-direction: column; gap: 22px; }
  .sec-title { font-size: 24px; font-weight: 700; color: ${colors.text}; margin-bottom: 12px; }
  .live-card {
    background: ${colors.card};
    border: 2.5px solid rgba(167, 29, 55, 0.45);
    border-radius: 26px;
    padding: 26px 30px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .live-left { display: flex; align-items: center; gap: 18px; }
  .av-pair { display: flex; align-items: center; }
  .av-pair .at-avatar:last-child { margin-left: -14px; border: 3px solid ${colors.card}; }
  .live-names { font-size: 28px; font-weight: 700; }
  .live-meta { display: flex; align-items: center; gap: 12px; margin-top: 8px; font-size: 19px; color: ${colors.mutedText}; }
  .live-score { font-size: 46px; font-weight: 800; color: ${colors.header}; }
  .list-card { background: ${colors.card}; border: 1.5px solid ${colors.border}; border-radius: 26px; overflow: hidden; }
  .list-row { padding: 22px 28px; display: flex; align-items: center; justify-content: space-between; font-size: 23px; position: relative; }
  .list-row + .list-row::before { content: ""; position: absolute; left: 28px; right: 28px; top: 0; height: 1px; background: #e5ebf4; }
  .row-left { display: flex; align-items: center; gap: 18px; }
  .row-name { font-weight: 600; }
  .row-sub { font-size: 18px; color: ${colors.mutedText}; margin-top: 3px; }
  .row-val { font-size: 21px; font-weight: 600; color: ${colors.mutedText}; }
  .fab {
    position: absolute;
    right: 46px;
    bottom: 84px;
    height: 68px;
    padding: 0 32px;
    border-radius: 22px;
    background: ${colors.action};
    color: #ffffff;
    box-shadow: 0 12px 28px rgba(167, 29, 55, 0.34);
    display: inline-flex;
    align-items: center;
    gap: 14px;
    font-size: 23px;
    font-weight: 700;
  }
</style></head>
<body>
  ${ANDROID_TABLET_CHROME}
  <div class="topbar">
    <div class="topbar-left">
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none"><path d="M19 12H5M12 19l-7-7 7-7" stroke="${colors.text}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <div class="topbar-title">Friday Table Tennis</div>
    </div>
    <span class="at-pill at-pill-open"><span style="width:9px;height:9px;border-radius:999px;background:${colors.openText};display:inline-block;"></span>Open</span>
  </div>

  <div class="grid">
    <div class="col">
      <div>
        <div class="sec-title">Live games</div>
        <div class="live-card">
          <div class="live-left">
            <div class="av-pair">
              <div class="at-avatar" style="background:${playerTints[0]};color:${colors.action};">M</div>
              <div class="at-avatar" style="background:${playerTints[1]};color:${colors.chartSecond};">A</div>
            </div>
            <div>
              <div class="live-names">Maya vs Alex</div>
              <div class="live-meta">
                <span class="at-pill at-pill-live" style="padding:3px 12px;font-size:16px;">• Live</span>
                <span>First to 11 · Courtside</span>
              </div>
            </div>
          </div>
          <div class="live-score">8 – 6</div>
        </div>
      </div>

      <div>
        <div class="sec-title">Game history</div>
        <div class="list-card">
          <div class="list-row">
            <div><div class="row-name">Maya vs Alex</div><div class="row-sub">Maya won · Dec 18, 2026</div></div>
            <span class="row-val" style="color:${colors.text};font-size:24px;">11 – 8</span>
          </div>
          <div class="list-row">
            <div><div class="row-name">Maya vs Alex</div><div class="row-sub">Maya won · Dec 17, 2026</div></div>
            <span class="row-val" style="color:${colors.text};font-size:24px;">11 – 6</span>
          </div>
          <div class="list-row">
            <div><div class="row-name">Alex vs Maya</div><div class="row-sub">Alex won · Dec 16, 2026</div></div>
            <span class="row-val" style="color:${colors.text};font-size:24px;">11 – 9</span>
          </div>
        </div>
      </div>
    </div>

    <div class="col">
      <div>
        <div class="sec-title">Roster</div>
        <div class="list-card">
          <div class="list-row">
            <div class="row-left">
              <div class="at-avatar" style="background:${playerTints[0]};color:${colors.action};">M</div>
              <span class="row-name">Maya · Organizer</span>
            </div>
            <span class="row-val">17 wins</span>
          </div>
          <div class="list-row">
            <div class="row-left">
              <div class="at-avatar" style="background:${playerTints[1]};color:${colors.chartSecond};">A</div>
              <span class="row-name">Alex</span>
            </div>
            <span class="row-val">11 wins</span>
          </div>
          <div class="list-row">
            <div class="row-left">
              <div class="at-avatar" style="background:${playerTints[2]};color:#5f377f;">S</div>
              <span class="row-name">Sam</span>
            </div>
            <span class="row-val">6 wins</span>
          </div>
          <div class="list-row">
            <div class="row-left">
              <div class="at-avatar" style="background:${playerTints[3]};color:${colors.openText};">N</div>
              <span class="row-name">Nina</span>
            </div>
            <span class="row-val">4 wins</span>
          </div>
        </div>
      </div>
    </div>
  </div>

  <div class="fab">+ Start game</div>
  ${ANDROID_TABLET_TASKBAR}
</body></html>`;
}

function renderAndroidTabletStatsHtml() {
  const weeks = [
    { label: "Nov 9", v: 2, o: 2 },
    { label: "Nov 16", v: 3, o: 1 },
    { label: "Nov 23", v: 2, o: 3 },
    { label: "Nov 30", v: 3, o: 2 },
    { label: "Dec 7", v: 3, o: 2 },
    { label: "Dec 14", v: 4, o: 1 },
  ];
  const chartW = 690;
  const chartH = 290;
  const plotL = 44;
  const plotR = 674;
  const plotT = 16;
  const plotB = 240;
  const plotH = plotB - plotT;
  const stepX = (plotR - plotL) / weeks.length;

  const gridLines = [0, 1, 2, 3, 4]
    .map((tick) => {
      const y = plotB - (tick / 4) * plotH;
      return `
        <line x1="${plotL}" y1="${y}" x2="${plotR}" y2="${y}" stroke="${colors.chartGrid}" stroke-width="1.8" ${tick > 0 ? 'stroke-dasharray="5 7"' : ""}/>
        <text x="${plotL - 14}" y="${y + 7}" text-anchor="end" font-size="18" fill="${colors.chartAxis}">${tick}</text>
      `;
    })
    .join("");

  const bars = weeks
    .map((w, i) => {
      const cx = plotL + stepX * (i + 0.5);
      const barW = 28;
      const gap = 8;
      const hV = (w.v / 4) * plotH;
      const hO = (w.o / 4) * plotH;
      return `
        <rect x="${cx - barW - gap / 2}" y="${plotB - hV}" width="${barW}" height="${hV}" rx="6" fill="${colors.chartFirst}"/>
        <rect x="${cx + gap / 2}" y="${plotB - hO}" width="${barW}" height="${hO}" rx="6" fill="${colors.chartSecond}"/>
        <text x="${cx}" y="${plotB + 32}" text-anchor="middle" font-size="18" fill="${colors.chartAxis}">${w.label}</text>
      `;
    })
    .join("");

  const formChips = ["W", "W", "W", "W", "L", "W", "L", "W", "W", "L"]
    .map((r) => {
      const won = r === "W";
      return `<span class="fchip" style="background:${won ? colors.open : colors.abandoned};color:${won ? colors.openText : colors.abandonedText};">${r}</span>`;
    })
    .join("");

  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  ${ANDROID_TABLET_BASE_CSS}
  .topbar {
    height: 78px;
    padding: 0 46px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .title { font-size: 38px; font-weight: 700; letter-spacing: -0.02em; }
  .opp-chip {
    padding: 10px 22px;
    border-radius: 999px;
    background: ${colors.card};
    border: 1.5px solid ${colors.border};
    font-size: 20px;
    font-weight: 600;
    color: ${colors.text};
  }
  .grid {
    padding: 6px 46px 0;
    display: grid;
    grid-template-columns: 0.94fr 1.06fr;
    gap: 28px;
  }
  .col { display: flex; flex-direction: column; gap: 20px; }
  .h2h-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
  .h2h-card { border-radius: 24px; padding: 26px 26px; display: flex; flex-direction: column; gap: 8px; }
  .h2h-name { font-size: 23px; font-weight: 600; }
  .h2h-wins { font-size: 46px; font-weight: 800; line-height: 1.05; }
  .h2h-stat { font-size: 19px; color: ${colors.text}; }
  .h2h-foot { font-size: 18px; color: ${colors.mutedText}; margin-top: 2px; }
  .form-card { padding: 24px 26px; display: flex; flex-direction: column; gap: 14px; }
  .form-row { display: flex; gap: 10px; }
  .fchip { width: 48px; height: 48px; border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 20px; font-weight: 700; }
  .trends-card { padding: 26px 28px; display: flex; flex-direction: column; gap: 16px; }
  .trends-head { display: flex; align-items: center; justify-content: space-between; }
  .seg { display: inline-flex; gap: 8px; }
  .seg-btn { padding: 8px 18px; border-radius: 999px; font-size: 18px; font-weight: 600; background: ${colors.secondary}; color: ${colors.mutedText}; }
  .seg-btn.active { background: #dce8ff; color: ${colors.chartSecond}; }
  .legend { display: flex; gap: 24px; font-size: 19px; font-weight: 700; }
  .ldot { width: 13px; height: 13px; border-radius: 4px; display: inline-block; margin-right: 8px; vertical-align: -1px; }
  .fin-card { padding: 18px 26px; display: flex; align-items: center; justify-content: space-between; font-size: 21px; }
  .m3-nav {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 52px;
    height: 74px;
    background: ${colors.card};
    border-top: 1px solid #e1e8f3;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 110px;
  }
  .m3-item { display: flex; align-items: center; gap: 12px; font-size: 20px; font-weight: 600; color: ${colors.mutedText}; }
  .m3-item.active { color: ${colors.action}; background: rgba(167, 29, 55, 0.1); padding: 10px 26px; border-radius: 999px; }
</style></head>
<body>
  ${ANDROID_TABLET_CHROME}
  <div class="topbar">
    <div style="display:flex;align-items:center;gap:20px;">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none"><path d="M19 12H5M12 5L5 12L12 19" stroke="${colors.text}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <div class="title">Head-to-head</div>
      <div class="opp-chip">Opponent: Alex</div>
      <span style="font-size:19px;color:${colors.mutedText};">28 finished</span>
    </div>
  </div>

  <div class="grid">
    <div class="col">
      <div class="h2h-grid">
        <div class="h2h-card" style="background:${playerTints[0]};border:1.5px solid rgba(167, 29, 55, 0.25);">
          <div class="h2h-name">Maya (you)</div>
          <div class="h2h-wins" style="color:${colors.chartFirst};">17 wins</div>
          <div class="h2h-stat">269 points</div>
          <div class="h2h-stat">52% point share</div>
          <div class="h2h-foot">Longest streak 4</div>
        </div>
        <div class="h2h-card" style="background:${playerTints[1]};border:1.5px solid ${colors.border};">
          <div class="h2h-name">Alex</div>
          <div class="h2h-wins" style="color:${colors.chartSecond};">11 wins</div>
          <div class="h2h-stat">248 points</div>
          <div class="h2h-stat">48% point share</div>
          <div class="h2h-foot">Longest streak 3</div>
        </div>
      </div>

      <div class="at-card form-card">
        <div style="display:flex;justify-content:space-between;align-items:baseline;">
          <span style="font-size:23px;font-weight:700;">Recent form</span>
          <span style="font-size:19px;color:${colors.mutedText};">Maya won 4 in a row</span>
        </div>
        <div class="form-row">${formChips}</div>
      </div>

      <div class="at-card fin-card">
        <div style="display:flex;align-items:center;gap:14px;">
          <span class="at-pill at-pill-open" style="padding:4px 14px;font-size:17px;">Win</span>
          <strong>11 – 8</strong>
          <span style="color:${colors.mutedText};">Friday Table Tennis</span>
        </div>
        <span style="color:${colors.mutedText};">Dec 18</span>
      </div>
    </div>

    <div class="col">
      <div class="at-card trends-card">
        <div class="trends-head">
          <span style="font-size:26px;font-weight:700;">Trends</span>
          <div class="seg">
            <span class="seg-btn active">By week</span>
            <span class="seg-btn">By month</span>
          </div>
        </div>
        <div class="legend">
          <span style="color:${colors.chartFirst};"><span class="ldot" style="background:${colors.chartFirst};"></span>Maya 17 wins</span>
          <span style="color:${colors.chartSecond};"><span class="ldot" style="background:${colors.chartSecond};"></span>Alex 11 wins</span>
        </div>
        <svg width="${chartW}" height="${chartH}" viewBox="0 0 ${chartW} ${chartH}" style="width:100%;height:auto;display:block;">
          ${gridLines}
          ${bars}
        </svg>
        <div style="font-size:18px;color:${colors.chartAxis};">28 games · 6 periods shown · Dec 14: Maya 4 wins · Alex 1 win</div>
      </div>
    </div>
  </div>
  ${ANDROID_TABLET_TASKBAR}
</body></html>`;
}

function renderAndroidTabletProfileHtml() {
  const formChips = ["W", "W", "W", "W", "L"]
    .map((r) => {
      const won = r === "W";
      return `<span class="fchip" style="background:${won ? colors.open : colors.abandoned};color:${won ? colors.openText : colors.abandonedText};">${r}</span>`;
    })
    .join("");

  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  ${ANDROID_TABLET_BASE_CSS}
  .topbar {
    height: 78px;
    padding: 0 46px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .title { font-size: 38px; font-weight: 700; letter-spacing: -0.02em; }
  .edit-btn { font-size: 22px; font-weight: 600; color: ${colors.action}; }
  .grid {
    padding: 8px 46px 26px;
    display: grid;
    grid-template-columns: 1.05fr 0.95fr;
    gap: 26px;
    height: calc(1000px - 44px - 78px - 58px);
  }
  .col { display: flex; flex-direction: column; gap: 20px; }
  .id-card { padding: 24px 28px; display: flex; align-items: center; gap: 20px; }
  .avatar-lg {
    width: 78px; height: 78px; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    font-size: 30px; font-weight: 700;
    background: ${playerTints[0]}; color: ${colors.action}; border: 1.5px solid ${colors.border};
  }
  .avatar-sm {
    width: 50px; height: 50px; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    font-size: 20px; font-weight: 700;
    background: ${colors.softSurface}; color: ${colors.text}; border: 1.5px solid ${colors.border};
  }
  .sec-head { display: flex; align-items: center; justify-content: space-between; padding: 0 4px; }
  .sec-lbl { font-size: 22px; font-weight: 600; color: ${colors.mutedText}; }
  .sec-link { font-size: 20px; font-weight: 600; color: ${colors.action}; }
  .kpi-row {
    display: grid; grid-template-columns: repeat(3, 1fr);
    padding: 24px 16px; border-bottom: 1.5px solid ${colors.border};
  }
  .kpi { display: flex; flex-direction: column; align-items: center; gap: 6px; border-right: 1.5px solid ${colors.border}; }
  .kpi:last-child { border-right: none; }
  .kpi-val { font-size: 40px; font-weight: 700; }
  .kpi-lbl { font-size: 18px; color: ${colors.mutedText}; }
  .row {
    display: flex; align-items: center; justify-content: space-between;
    padding: 20px 26px; border-bottom: 1.5px solid ${colors.border}; font-size: 21px;
  }
  .row:last-child { border-bottom: none; }
  .fchips { display: flex; gap: 8px; }
  .fchip {
    width: 36px; height: 36px; border-radius: 9px;
    display: inline-flex; align-items: center; justify-content: center;
    font-size: 18px; font-weight: 700;
  }
</style></head><body>
  ${ANDROID_TABLET_CHROME}
  <div class="topbar">
    <div class="title">My Profile</div>
    <div class="edit-btn">Edit</div>
  </div>

  <div class="grid">
    <div class="col">
      <div class="at-card id-card">
        <div class="avatar-lg">M</div>
        <div>
          <div style="font-size:28px;font-weight:700;">Maya</div>
          <div style="font-size:20px;color:${colors.mutedText};margin-top:3px;">Table tennis</div>
        </div>
      </div>

      <div class="sec-head">
        <span class="sec-lbl">Table tennis statistics</span>
        <span class="sec-link">Head-to-head</span>
      </div>
      <div class="at-card">
        <div class="kpi-row">
          <div class="kpi"><span class="kpi-val">17</span><span class="kpi-lbl">Wins</span></div>
          <div class="kpi"><span class="kpi-val">11</span><span class="kpi-lbl">Losses</span></div>
          <div class="kpi"><span class="kpi-val">61%</span><span class="kpi-lbl">Win rate</span></div>
        </div>
        <div class="row">
          <span style="color:${colors.mutedText};">Current streak</span>
          <strong>4 wins</strong>
        </div>
        <div class="row">
          <span style="color:${colors.mutedText};">Recent form</span>
          <div class="fchips">${formChips}</div>
        </div>
      </div>
    </div>

    <div class="col">
      <div class="sec-head">
        <span class="sec-lbl">Friends</span>
        <span class="sec-link">See all (3)</span>
      </div>
      <div class="at-card">
        <div class="row">
          <div style="display:flex;align-items:center;gap:16px;font-weight:600;"><span class="avatar-sm">A</span>Alex</div>
          <span style="color:${colors.mutedText};">Friends</span>
        </div>
        <div class="row">
          <div style="display:flex;align-items:center;gap:16px;font-weight:600;"><span class="avatar-sm">N</span>Nina</div>
          <span style="color:${colors.mutedText};">Friends</span>
        </div>
        <div class="row">
          <div style="display:flex;align-items:center;gap:14px;color:${colors.mutedText};"><span class="avatar-sm" style="width:40px;height:40px;font-size:16px;">S</span>+1 other friend</div>
        </div>
      </div>

      <div class="sec-head">
        <span class="sec-lbl">Settings</span>
      </div>
      <div class="at-card">
        <div class="row">
          <span>Language</span>
          <span style="color:${colors.mutedText};">English</span>
        </div>
        <div class="row">
          <span>Privacy policy</span>
          <span style="color:${colors.mutedText};">&rsaquo;</span>
        </div>
      </div>
    </div>
  </div>
  ${ANDROID_TABLET_TASKBAR}
</body></html>`;
}

function renderAndroidTabletProgressionHtml() {
  const rallies = [
    [1, 0],
    [1, 1],
    [2, 1],
    [2, 2],
    [2, 3],
    [2, 4],
    [3, 4],
    [3, 5],
    [4, 5],
    [5, 5],
    [6, 5],
    [6, 6],
    [7, 6],
    [7, 7],
    [8, 7],
    [8, 8],
    [9, 8],
    [10, 8],
    [11, 8],
  ];
  const selectedRally = 17;
  const chartW = 800;
  const chartH = 310;
  const plotL = 52;
  const plotR = 782;
  const plotT = 18;
  const plotB = 262;
  const midY = (plotT + plotB) / 2;
  const halfH = (plotB - plotT) / 2;
  const limit = 3;
  const stepX = (plotR - plotL) / rallies.length;

  const yTicks = [3, 2, 1, 0, -1, -2, -3]
    .map((tick) => {
      const y = midY - (tick / limit) * halfH;
      const label = tick > 0 ? `+${tick}` : String(tick);
      return `
        <line x1="${plotL}" y1="${y}" x2="${plotR}" y2="${y}" stroke="${tick === 0 ? colors.chartTie : colors.chartGrid}" stroke-width="${tick === 0 ? 2.4 : 1.6}" ${tick === 0 ? "" : 'stroke-dasharray="5 7"'}/>
        <text x="${plotL - 14}" y="${y + 7}" text-anchor="end" font-size="18" fill="${colors.chartAxis}">${label}</text>
      `;
    })
    .join("");

  const xLabels = [1, 5, 10, 15, 19]
    .map((n) => {
      const cx = plotL + stepX * (n - 0.5);
      return `<text x="${cx}" y="${plotB + 34}" text-anchor="middle" font-size="18" fill="${colors.chartAxis}">${n}</text>`;
    })
    .join("");

  const selX = plotL + stepX * (selectedRally - 1);
  const selHighlight = `<rect x="${selX}" y="${plotT}" width="${stepX}" height="${plotB - plotT}" fill="${colors.chartSelection}" rx="4"/>`;

  const bars = rallies
    .map(([v, o], idx) => {
      const margin = v - o;
      const cx = plotL + stepX * (idx + 0.5);
      const barW = stepX * 0.62;
      if (margin === 0) {
        return `<circle cx="${cx}" cy="${midY}" r="6" fill="${colors.chartTie}"/>`;
      }
      const h = (Math.abs(margin) / limit) * halfH;
      const y = margin > 0 ? midY - h : midY;
      const fill = margin > 0 ? colors.chartFirst : colors.chartSecond;
      return `<rect x="${cx - barW / 2}" y="${y}" width="${barW}" height="${h}" rx="5" fill="${fill}"/>`;
    })
    .join("");

  const selMargin =
    rallies[selectedRally - 1][0] - rallies[selectedRally - 1][1];
  const selDot = `<circle cx="${plotL + stepX * (selectedRally - 0.5)}" cy="${midY - (selMargin / limit) * halfH}" r="9" fill="${colors.chartFirst}" stroke="#fff" stroke-width="3"/>`;

  const moments = [
    { rally: 8, label: "Alex’s biggest lead", v: 3, o: 5 },
    { rally: 10, label: "Level again", v: 5, o: 5 },
    { rally: 16, label: "Last tie", v: 8, o: 8 },
    {
      rally: 17,
      label: "Maya took the final lead",
      v: 9,
      o: 8,
      selected: true,
    },
    { rally: 19, label: "Maya won", v: 11, o: 8 },
  ];

  const momentRows = moments
    .map(
      (m) => `
      <div class="m-row ${m.selected ? "selected" : ""}">
        <div>
          <div class="m-rally">Rally ${m.rally}</div>
          <div class="m-label">${m.label}</div>
        </div>
        <div class="m-chips">
          <span class="s-chip" style="background:${playerTints[0]};color:${colors.chartFirst};">${m.v}</span>
          <span class="s-chip" style="background:${playerTints[1]};color:${colors.chartSecond};">${m.o}</span>
        </div>
      </div>
    `,
    )
    .join("");

  const sliderPct = ((selectedRally - 1) / (rallies.length - 1)) * 100;

  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  ${ANDROID_TABLET_BASE_CSS}
  .topbar {
    height: 76px;
    padding: 0 46px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .tb-left { display: flex; align-items: center; gap: 20px; }
  .tb-title { font-size: 32px; font-weight: 700; }
  .tb-action { font-size: 21px; font-weight: 700; color: ${colors.action}; }
  .subhead { padding: 0 46px 14px; display: flex; align-items: baseline; gap: 18px; }
  .sh-score { font-size: 36px; font-weight: 800; letter-spacing: -0.02em; }
  .sh-meta { font-size: 21px; color: ${colors.mutedText}; }
  .grid { padding: 4px 46px 0; display: grid; grid-template-columns: 1.28fr 0.72fr; gap: 26px; }
  .chart-card { padding: 26px 30px; display: flex; flex-direction: column; gap: 14px; }
  .inspect-strip {
    background: ${colors.secondary};
    border-radius: 18px;
    padding: 18px 22px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .axis-lbl { font-size: 19px; font-weight: 700; }
  .slider-track { position: relative; height: 14px; border-radius: 999px; background: #dbe3f0; margin-top: 8px; }
  .slider-fill { position: absolute; left: 0; top: 0; bottom: 0; width: ${sliderPct}%; border-radius: 999px; background: ${colors.chartFirst}; }
  .slider-handle { position: absolute; left: ${sliderPct}%; top: 50%; transform: translate(-50%, -50%); width: 10px; height: 36px; border-radius: 999px; background: ${colors.chartFirst}; border: 3px solid #fff; }
  .moments-card { padding: 26px 24px; display: flex; flex-direction: column; gap: 12px; }
  .m-row { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; border-radius: 16px; }
  .m-row.selected { background: ${colors.chartSelection}; }
  .m-rally { font-size: 17px; color: ${colors.chartAxis}; }
  .m-label { font-size: 21px; font-weight: 600; margin-top: 2px; }
  .m-chips { display: flex; gap: 8px; }
  .s-chip { min-width: 42px; height: 38px; padding: 0 10px; border-radius: 10px; display: flex; align-items: center; justify-content: center; font-size: 20px; font-weight: 700; }
</style></head>
<body>
  ${ANDROID_TABLET_CHROME}
  <div class="topbar">
    <div class="tb-left">
      <svg width="30" height="30" viewBox="0 0 24 24" fill="none"><path d="M19 12H5M12 19l-7-7 7-7" stroke="${colors.text}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <div class="tb-title">Game progression</div>
    </div>
    <div class="tb-action">Scoreboard</div>
  </div>

  <div class="subhead">
    <span class="sh-score">Maya 11 – 8 Alex</span>
    <span class="sh-meta">Maya won · Dec 18, 2026</span>
  </div>

  <div class="grid">
    <div class="at-card chart-card">
      <div class="inspect-strip">
        <div>
          <div style="font-size:18px;font-weight:600;color:${colors.chartAxis};">Rally 17 of 19</div>
          <div style="font-size:30px;font-weight:800;margin-top:2px;">
            <span style="color:${colors.chartFirst};">Maya 9</span>
            <span style="color:${colors.chartAxis};"> – </span>
            <span style="color:${colors.chartSecond};">8 Alex</span>
          </div>
        </div>
        <div style="font-size:19px;color:${colors.chartAxis};font-weight:600;">Maya scored · Final lead established</div>
      </div>

      <div class="axis-lbl" style="color:${colors.chartFirst};">Maya ahead</div>
      <svg width="${chartW}" height="${chartH}" viewBox="0 0 ${chartW} ${chartH}" style="width:100%;height:auto;display:block;">
        ${selHighlight}
        ${yTicks}
        ${bars}
        ${selDot}
        ${xLabels}
      </svg>
      <div style="display:flex;justify-content:space-between;align-items:baseline;">
        <span class="axis-lbl" style="color:${colors.chartSecond};">Alex ahead</span>
        <span style="font-size:18px;color:${colors.chartAxis};">Dots mark ties · Rally</span>
      </div>
      <div>
        <div style="display:flex;justify-content:space-between;font-size:20px;font-weight:700;">
          <span>Inspect rally</span>
          <span style="color:${colors.chartAxis};font-weight:600;">17 / 19</span>
        </div>
        <div class="slider-track">
          <div class="slider-fill"></div>
          <div class="slider-handle"></div>
        </div>
      </div>
    </div>

    <div class="at-card moments-card">
      <div style="font-size:24px;font-weight:700;padding:0 8px 4px;">Key moments</div>
      ${momentRows}
    </div>
  </div>
  ${ANDROID_TABLET_TASKBAR}
</body></html>`;
}

// ---------------------------------------------------------------------------
// Store Showcase Slide Builder — iPad (Portrait 3:4) & Android Tablet (Landscape 16:9)
// ---------------------------------------------------------------------------

function buildTabletShowcaseSlideHtml({
  width,
  height,
  platform, // "ipad" | "android-tablet"
  theme, // "hero" | "dark" | "light"
  headline,
  subtitle,
  screenUri,
  showBrandLockup = false,
}) {
  const isIpad = platform === "ipad";
  const isLight = theme === "light";
  const isHero = theme === "hero";

  const bgCss = isHero
    ? "background: linear-gradient(175deg, #0f1b30 0%, #15243e 52%, #0e192d 100%);"
    : isLight
      ? "background: linear-gradient(172deg, #f8faff 0%, #f1f5fc 55%, #e5edf8 100%);"
      : "background: linear-gradient(168deg, #1b2f52 0%, #15243e 46%, #0d182b 100%);";

  const titleColor = isLight ? colors.header : colors.headerText;
  const subColor = isLight ? colors.mutedText : "rgba(247, 249, 255, 0.80)";
  const lineColor = isLight
    ? "rgba(21, 36, 62, 0.06)"
    : "rgba(247, 249, 255, 0.07)";

  const s = isIpad ? width / 2064 : width / 1920;
  const px = (v) => `${(v * s).toFixed(2)}px`;

  const copyTop = isIpad
    ? Math.round((showBrandLockup ? 92 : 118) * s)
    : Math.round((showBrandLockup ? 34 : 44) * s);
  const stageTop = isIpad
    ? Math.round((showBrandLockup ? 492 : 436) * s)
    : Math.round((showBrandLockup ? 236 : 204) * s);

  const screenW = isIpad
    ? Math.round(1584 * s)
    : Math.round((showBrandLockup ? 1192 : 1232) * s);
  const screenH = isIpad
    ? Math.round((screenW * 2224) / 1668)
    : Math.round((screenW * 1000) / 1600);
  const bezelPad = isIpad ? Math.round(36 * s) : Math.round(22 * s);
  const screenRadius = isIpad ? Math.round(48 * s) : Math.round(24 * s);
  const frameRadius = screenRadius + bezelPad;

  const heroPhotoLayer = isHero
    ? `<img class="hero-photo" src="${ASSETS.background}" alt="" />
       <div class="hero-scrim"></div>`
    : "";

  const courtLines = `
    <svg class="court-lines" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">
      <line x1="${(width * 0.5).toFixed(1)}" y1="0" x2="${(width * 0.5).toFixed(1)}" y2="${height}" stroke="${lineColor}" stroke-width="${px(2)}"/>
      <line x1="0" y1="${(stageTop + 28 * s).toFixed(1)}" x2="${width}" y2="${(stageTop + 28 * s).toFixed(1)}" stroke="${lineColor}" stroke-width="${px(2)}"/>
      <rect x="${px(isIpad ? 56 : 36)}" y="${px(isIpad ? 56 : 36)}" width="${(width - (isIpad ? 112 : 72) * s).toFixed(1)}" height="${(height - (isIpad ? 112 : 72) * s).toFixed(1)}" rx="${px(32)}" stroke="${lineColor}" stroke-width="${px(2)}"/>
    </svg>
  `;

  const brandLockup = showBrandLockup
    ? `<div class="brand-lockup">
         <img src="${ASSETS.glyph}" alt="" class="brand-glyph"/>
         <span>Uchiva</span>
       </div>`
    : "";

  const bezelCamera = `<div class="tablet-camera"></div>`;

  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${width}px;
    height: ${height}px;
    overflow: hidden;
    position: relative;
    ${bgCss}
    font-family: "Basis Grotesque Pro", -apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .hero-photo {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    opacity: 0.28;
    filter: saturate(0.88) contrast(1.06);
  }
  .hero-scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      180deg,
      rgba(13, 24, 43, 0.88) 0%,
      rgba(21, 36, 62, 0.72) 42%,
      rgba(13, 24, 43, 0.9) 100%
    );
  }
  .court-lines { position: absolute; inset: 0; pointer-events: none; }
  .copy {
    position: absolute;
    top: ${copyTop}px;
    left: ${px(isIpad ? 100 : 80)};
    right: ${px(isIpad ? 100 : 80)};
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    z-index: 3;
  }
  .brand-lockup {
    display: inline-flex;
    align-items: center;
    gap: ${px(isIpad ? 20 : 12)};
    margin-bottom: ${px(isIpad ? 28 : 10)};
    font-size: ${px(isIpad ? 56 : 30)};
    font-weight: 700;
    letter-spacing: -0.02em;
    color: ${colors.headerText};
  }
  .brand-glyph {
    width: ${px(isIpad ? 72 : 38)};
    height: ${px(isIpad ? 72 : 38)};
    display: block;
  }
  .headline {
    font-size: ${px(isIpad ? 116 : 58)};
    font-weight: 700;
    line-height: 1.06;
    letter-spacing: -0.03em;
    color: ${titleColor};
    max-width: 100%;
    text-wrap: balance;
  }
  .subtitle {
    margin-top: ${px(isIpad ? 24 : 10)};
    font-size: ${px(isIpad ? 52 : 26)};
    font-weight: 400;
    line-height: 1.3;
    letter-spacing: -0.01em;
    color: ${subColor};
    max-width: ${px(isIpad ? 1560 : 1360)};
    text-wrap: balance;
  }
  .stage-single {
    position: absolute;
    top: ${stageTop}px;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    justify-content: center;
    align-items: flex-start;
    z-index: 2;
  }
  .tablet-frame {
    padding: ${bezelPad}px;
    border-radius: ${frameRadius}px;
    background: linear-gradient(155deg, #2b3446 0%, #111622 38%, #090d16 100%);
    box-shadow: ${
      isLight
        ? `0 ${px(48)} ${px(110)} rgba(16, 28, 49, 0.24), 0 ${px(14)} ${px(34)} rgba(16, 28, 49, 0.14)`
        : `0 ${px(56)} ${px(120)} rgba(4, 9, 20, 0.56), 0 ${px(18)} ${px(38)} rgba(4, 9, 20, 0.36)`
    };
    position: relative;
  }
  .tablet-frame::after {
    content: "";
    position: absolute;
    inset: ${px(2)};
    border-radius: inherit;
    border: ${px(2.5)} solid rgba(255, 255, 255, 0.16);
    pointer-events: none;
  }
  .tablet-camera {
    position: absolute;
    top: ${Math.round(bezelPad / 2)}px;
    left: 50%;
    transform: translate(-50%, -50%);
    width: ${px(isIpad ? 14 : 9)};
    height: ${px(isIpad ? 14 : 9)};
    border-radius: 999px;
    background: #1d2638;
    border: ${px(1.5)} solid rgba(255, 255, 255, 0.12);
    z-index: 4;
  }
  .tablet-screen {
    width: ${screenW}px;
    height: ${screenH}px;
    border-radius: ${screenRadius}px;
    overflow: hidden;
    background: ${colors.panel};
  }
  .tablet-screen img {
    width: 100%;
    height: 100%;
    display: block;
    object-fit: cover;
  }
</style></head>
<body>
  ${heroPhotoLayer}
  ${courtLines}
  <div class="copy">
    ${brandLockup}
    <h1 class="headline">${headline}</h1>
    <p class="subtitle">${subtitle}</p>
  </div>
  <div class="stage-single">
    <div class="tablet-frame">
      ${bezelCamera}
      <div class="tablet-screen">
        <img src="${screenUri}" alt="" />
      </div>
    </div>
  </div>
</body></html>`;
}

// ---------------------------------------------------------------------------
// Google Play Icon (512x512 RGBA) & Feature Graphic (1024x500 RGB)
// ---------------------------------------------------------------------------

function renderPlayIconHtml() {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: 512px; height: 512px; overflow: hidden; }
</style></head>
<body>
  <svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 108 108">
    <rect width="108" height="108" fill="${colors.header}"/>
    <path d="${PADDLE_PATH}" transform="rotate(42 52 54)" fill="${colors.headerText}"/>
    <path d="${BALL_PATH}" fill="${colors.rose}"/>
  </svg>
</body></html>`;
}

function renderFeatureGraphicHtml() {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1024px;
    height: 500px;
    overflow: hidden;
    position: relative;
    background: ${colors.header};
    font-family: "Basis Grotesque Pro", -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .bg {
    position: absolute;
    inset: 0;
    width: 1024px;
    height: 500px;
    object-fit: cover;
  }
  .scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(92deg, rgba(13, 24, 43, 0.72) 0%, rgba(21, 36, 62, 0.42) 55%, rgba(13, 24, 43, 0.34) 100%);
  }
  .brand {
    position: absolute;
    left: 112px;
    top: 112px;
    z-index: 2;
  }
  .glyph { width: 68px; height: 68px; display: block; margin-bottom: 20px; }
  .title {
    font-size: 78px;
    font-weight: 700;
    line-height: 1;
    letter-spacing: -0.03em;
    color: ${colors.headerText};
  }
  .sub {
    margin-top: 16px;
    font-size: 25px;
    font-weight: 400;
    color: rgba(247, 249, 255, 0.88);
    letter-spacing: -0.005em;
  }
  .phone {
    position: absolute;
    left: 558px;
    top: 56px;
    padding: 7px;
    border-radius: 26px;
    background: #0c1525;
    box-shadow: 6px 14px 32px rgba(4, 9, 20, 0.56);
    border: 1px solid rgba(148, 163, 184, 0.4);
    z-index: 2;
  }
  .phone img {
    width: 206px;
    height: 366px;
    border-radius: 19px;
    display: block;
    object-fit: cover;
  }
  .watch {
    position: absolute;
    left: 744px;
    top: 206px;
    padding: 7px;
    border-radius: 999px;
    background: #0c1525;
    box-shadow: 6px 14px 32px rgba(4, 9, 20, 0.62);
    border: 1.5px solid rgba(165, 178, 199, 0.5);
    z-index: 3;
  }
  .watch img {
    width: 184px;
    height: 184px;
    border-radius: 999px;
    display: block;
    object-fit: cover;
  }
</style></head>
<body>
  <img class="bg" src="${ASSETS.background}" alt=""/>
  <div class="scrim"></div>
  <div class="brand">
    <img class="glyph" src="${ASSETS.glyph}" alt=""/>
    <div class="title">Uchiva</div>
    <div class="sub">Table tennis scoring</div>
  </div>
  <div class="phone">
    <img src="${ASSETS.androidScoreboard}" alt=""/>
  </div>
  <div class="watch">
    <img src="${ASSETS.wearScoreboard}" alt=""/>
  </div>
</body></html>`;
}

// ---------------------------------------------------------------------------
// Main pipeline
// ---------------------------------------------------------------------------

async function main() {
  const renderer = await launchCdpRenderer();
  const report = [];

  try {
    // 1. Render faithful iOS 18 screens matching apps/apple/iPhone SwiftUI views
    const iosCompetitionBuf = await renderer.render(
      renderIosCompetitionHtml(),
      1206,
      2622,
    );
    const iosStatsBuf = await renderer.render(renderIosStatsHtml(), 1206, 2622);
    const iosProgressionBuf = await renderer.render(
      renderIosProgressionHtml(),
      1206,
      2622,
    );

    const iosScreens = {
      scoreboard: ASSETS.iphoneScoreboard,
      competition: `data:image/png;base64,${iosCompetitionBuf.toString("base64")}`,
      stats: `data:image/png;base64,${iosStatsBuf.toString("base64")}`,
      progression: `data:image/png;base64,${iosProgressionBuf.toString("base64")}`,
      profile: ASSETS.iphoneProfile,
    };

    // 2. Apple App Store Icon (1024x1024, 24-bit RGB PNG, no alpha)
    const appleIconSrc = join(
      root,
      "apps/apple/iPhone/Assets.xcassets/AppIcon.appiconset/uchiva-app-icon.png",
    );
    const appleIconOut = join(outBase, "app-store/app-icon-1024.png");
    report.push({
      file: "app-store/app-icon-1024.png",
      ...writeNormalizedPng(appleIconOut, readFileSync(appleIconSrc), {
        withAlpha: false,
      }),
    });

    // 3. Apple Watch Screenshots (416x496, 24-bit RGB PNG, UI-only, no alpha)
    const watchLiveOut = join(
      outBase,
      "app-store/watch/01-live-scoreboard.png",
    );
    report.push({
      file: "app-store/watch/01-live-scoreboard.png",
      ...writeNormalizedPng(
        watchLiveOut,
        readFileSync(join(aboutAssetsDir, "apple-watch-scoreboard.png")),
        { withAlpha: false },
      ),
    });

    const watchSwitchBuf = await renderer.render(
      renderWatchSwitchHandsHtml(),
      416,
      496,
    );
    report.push({
      file: "app-store/watch/02-switch-hands.png",
      ...writeNormalizedPng(
        join(outBase, "app-store/watch/02-switch-hands.png"),
        watchSwitchBuf,
        { withAlpha: false },
      ),
    });

    report.push({
      file: "app-store/watch/03-rematch.png",
      ...writeNormalizedPng(
        join(outBase, "app-store/watch/03-rematch.png"),
        readFileSync(join(aboutAssetsDir, "apple-watch-rematch.png")),
        { withAlpha: false },
      ),
    });

    // 4. Apple App Store iPhone Showcase Slides (6.3" 1206x2622, 6.5" 1284x2778 & 6.9" 1320x2868)
    const iosSlides = [
      {
        name: "01-live-scoreboard.png",
        theme: "hero",
        showBrandLockup: true,
        headline: "Keep score at the table",
        subtitle: "Live points, serving order, and quick corrections.",
        phoneScreenUri: iosScreens.scoreboard,
      },
      {
        name: "02-apple-watch-companion.png",
        theme: "dark",
        headline: "Score from your wrist",
        subtitle: "Tap or swipe on Apple Watch while iPhone stays in sync.",
        phoneScreenUri: iosScreens.scoreboard,
        watchScreenUri: ASSETS.appleWatchScoreboard,
      },
      {
        name: "03-competitions.png",
        theme: "light",
        headline: "Organize every match",
        subtitle: "Manage rosters, games to 11 or 21, and match history.",
        phoneScreenUri: iosScreens.competition,
      },
      {
        name: "04-head-to-head-stats.png",
        theme: "dark",
        headline: "Head&#8209;to&#8209;head stats",
        subtitle: "Compare wins, streaks, and weekly trends with every player.",
        phoneScreenUri: iosScreens.stats,
      },
      {
        name: "05-rally-progression.png",
        theme: "light",
        headline: "Inspect every rally",
        subtitle: "Scrub lead margins, exact scores, and turning points.",
        phoneScreenUri: iosScreens.progression,
      },
      {
        name: "06-my-profile.png",
        theme: "dark",
        headline: "Your record at a glance",
        subtitle: "Track wins, streaks, recent form, friends, and settings.",
        phoneScreenUri: iosScreens.profile,
      },
    ];

    for (const [slot, width, height] of [
      ["iphone-6.3", 1206, 2622],
      ["iphone-6.5", 1284, 2778],
      ["iphone-6.9", 1320, 2868],
    ]) {
      for (const slide of iosSlides) {
        const buf = await renderer.render(
          buildShowcaseSlideHtml({
            width,
            height,
            platform: "ios",
            ...slide,
          }),
          width,
          height,
        );
        const rel = `app-store/${slot}/${slide.name}`;
        report.push({
          file: rel,
          ...writeNormalizedPng(join(outBase, rel), buf, { withAlpha: false }),
        });
      }
    }

    // 4b. Apple App Store iPad 13" Showcase Slides (2064x2752, 3:4 portrait, 24-bit RGB PNG)
    const ipadScoreboardBuf = await renderer.render(
      renderIpadScoreboardHtml(),
      1668,
      2224,
    );
    const ipadCourtsideBuf = await renderer.render(
      renderIpadCourtsideHtml(),
      1668,
      2224,
    );
    const ipadCompetitionBuf = await renderer.render(
      renderIpadCompetitionHtml(),
      1668,
      2224,
    );
    const ipadStatsBuf = await renderer.render(
      renderIpadStatsHtml(),
      1668,
      2224,
    );
    const ipadProgressionBuf = await renderer.render(
      renderIpadProgressionHtml(),
      1668,
      2224,
    );
    const ipadProfileBuf = await renderer.render(
      renderIpadProfileHtml(),
      1668,
      2224,
    );

    const ipadSlides = [
      {
        name: "01-live-scoreboard.png",
        theme: "hero",
        showBrandLockup: true,
        headline: "Keep score at the table",
        subtitle: "Live points, serving order, and quick corrections.",
        screenUri: `data:image/png;base64,${ipadScoreboardBuf.toString("base64")}`,
      },
      {
        name: "02-courtside-mode.png",
        theme: "dark",
        headline: "Built for courtside play",
        subtitle: "Full-screen tap scoring with screen lock and instant undo.",
        screenUri: `data:image/png;base64,${ipadCourtsideBuf.toString("base64")}`,
      },
      {
        name: "03-competitions.png",
        theme: "light",
        headline: "Organize every match",
        subtitle: "Manage rosters, games to 11 or 21, and match history.",
        screenUri: `data:image/png;base64,${ipadCompetitionBuf.toString("base64")}`,
      },
      {
        name: "04-head-to-head-stats.png",
        theme: "dark",
        headline: "Head&#8209;to&#8209;head stats",
        subtitle: "Compare wins, streaks, and weekly trends with every player.",
        screenUri: `data:image/png;base64,${ipadStatsBuf.toString("base64")}`,
      },
      {
        name: "05-rally-progression.png",
        theme: "light",
        headline: "Inspect every rally",
        subtitle: "Scrub lead margins, exact scores, and turning points.",
        screenUri: `data:image/png;base64,${ipadProgressionBuf.toString("base64")}`,
      },
      {
        name: "06-my-profile.png",
        theme: "dark",
        headline: "Your record at a glance",
        subtitle: "Track wins, streaks, recent form, friends, and settings.",
        screenUri: `data:image/png;base64,${ipadProfileBuf.toString("base64")}`,
      },
    ];

    for (const slide of ipadSlides) {
      const buf = await renderer.render(
        buildTabletShowcaseSlideHtml({
          width: 2064,
          height: 2752,
          platform: "ipad",
          ...slide,
        }),
        2064,
        2752,
      );
      const rel = `app-store/ipad-13/${slide.name}`;
      report.push({
        file: rel,
        ...writeNormalizedPng(join(outBase, rel), buf, { withAlpha: false }),
      });
    }

    // 5. Google Play App Icon (512x512, 32-bit RGBA PNG, <= 1024 KB)
    const playIconBuf = await renderer.render(renderPlayIconHtml(), 512, 512);
    report.push({
      file: "google-play/app-icon-512.png",
      ...writeNormalizedPng(
        join(outBase, "google-play/app-icon-512.png"),
        playIconBuf,
        { withAlpha: true },
      ),
    });

    // 6. Google Play Feature Graphic (1024x500, 24-bit RGB PNG + JPEG)
    const featureBuf = await renderer.render(
      renderFeatureGraphicHtml(),
      1024,
      500,
    );
    const featurePngOut = join(outBase, "google-play/feature-graphic.png");
    const featureJpgOut = join(outBase, "google-play/feature-graphic.jpg");
    report.push({
      file: "google-play/feature-graphic.png",
      ...writeNormalizedPng(featurePngOut, featureBuf, { withAlpha: false }),
    });
    writeJpegFromPng(featurePngOut, featureJpgOut);
    copyFileSync(featureJpgOut, join(outBase, "feature-graphic.jpg"));
    copyFileSync(featurePngOut, join(rawPlayDir, "feature-graphic.png"));

    // 7. Google Play Phone Showcase Slides (1080x1920, 9:16, 24-bit RGB PNG)
    const playSlides = [
      {
        name: "01-live-scoreboard.png",
        theme: "hero",
        showBrandLockup: true,
        headline: "Keep score at the table",
        subtitle: "Live points, serving order, and quick corrections.",
        phoneScreenUri: ASSETS.androidScoreboard,
      },
      {
        name: "02-wear-os-companion.png",
        theme: "dark",
        headline: "Score from your wrist",
        subtitle: "Tap or swipe on Wear OS while your phone stays in sync.",
        phoneScreenUri: ASSETS.androidScoreboard,
        watchScreenUri: ASSETS.wearScoreboard,
      },
      {
        name: "03-competitions.png",
        theme: "light",
        headline: "Organize competitions",
        subtitle: "Run rosters, play to 11 or 21, and follow live games.",
        phoneScreenUri: ASSETS.androidCompetition,
      },
      {
        name: "04-head-to-head-stats.png",
        theme: "dark",
        headline: "Head&#8209;to&#8209;head trends",
        subtitle: "Compare weekly wins and review finished matches.",
        phoneScreenUri: ASSETS.androidStats,
      },
      {
        name: "05-rally-progression.png",
        theme: "light",
        headline: "Review every rally",
        subtitle: "Scrub lead margins and inspect key turning points.",
        phoneScreenUri: ASSETS.androidProgression,
      },
      {
        name: "06-my-profile.png",
        theme: "dark",
        headline: "Your record at a glance",
        subtitle: "Track wins, streaks, recent form, friends, and settings.",
        phoneScreenUri: ASSETS.androidProfile,
      },
    ];

    for (const slide of playSlides) {
      const buf = await renderer.render(
        buildShowcaseSlideHtml({
          width: 1080,
          height: 1920,
          platform: "android",
          ...slide,
        }),
        1080,
        1920,
      );
      const rel = `google-play/phone/${slide.name}`;
      report.push({
        file: rel,
        ...writeNormalizedPng(join(outBase, rel), buf, { withAlpha: false }),
      });
    }

    // 7b. Google Play 7-inch & 10-inch Tablet Showcase Slides (1920x1080 & 2560x1440, 16:9, 24-bit RGB PNG)
    const androidTabletScoreboardBuf = await renderer.render(
      renderAndroidTabletScoreboardHtml(),
      1600,
      1000,
    );
    const androidTabletCourtsideBuf = await renderer.render(
      renderAndroidTabletCourtsideHtml(),
      1600,
      1000,
    );
    const androidTabletCompetitionBuf = await renderer.render(
      renderAndroidTabletCompetitionHtml(),
      1600,
      1000,
    );
    const androidTabletStatsBuf = await renderer.render(
      renderAndroidTabletStatsHtml(),
      1600,
      1000,
    );
    const androidTabletProgressionBuf = await renderer.render(
      renderAndroidTabletProgressionHtml(),
      1600,
      1000,
    );
    const androidTabletProfileBuf = await renderer.render(
      renderAndroidTabletProfileHtml(),
      1600,
      1000,
    );

    const playTabletSlides = [
      {
        name: "01-live-scoreboard.png",
        theme: "hero",
        showBrandLockup: true,
        headline: "Keep score at the table",
        subtitle: "Live points, serving order, and quick corrections.",
        screenUri: `data:image/png;base64,${androidTabletScoreboardBuf.toString("base64")}`,
      },
      {
        name: "02-courtside-mode.png",
        theme: "dark",
        headline: "Built for courtside play",
        subtitle:
          "Full-screen split-court scoring with screen lock and quick undo.",
        screenUri: `data:image/png;base64,${androidTabletCourtsideBuf.toString("base64")}`,
      },
      {
        name: "03-competitions.png",
        theme: "light",
        headline: "Organize competitions",
        subtitle: "Run rosters, play to 11 or 21, and follow live games.",
        screenUri: `data:image/png;base64,${androidTabletCompetitionBuf.toString("base64")}`,
      },
      {
        name: "04-head-to-head-stats.png",
        theme: "dark",
        headline: "Head&#8209;to&#8209;head trends",
        subtitle: "Compare weekly wins and review finished matches.",
        screenUri: `data:image/png;base64,${androidTabletStatsBuf.toString("base64")}`,
      },
      {
        name: "05-rally-progression.png",
        theme: "light",
        headline: "Review every rally",
        subtitle: "Scrub lead margins and inspect key turning points.",
        screenUri: `data:image/png;base64,${androidTabletProgressionBuf.toString("base64")}`,
      },
      {
        name: "06-my-profile.png",
        theme: "dark",
        headline: "Your record at a glance",
        subtitle: "Track wins, streaks, recent form, friends, and settings.",
        screenUri: `data:image/png;base64,${androidTabletProfileBuf.toString("base64")}`,
      },
    ];

    for (const [slot, width, height] of [
      ["tablet-7", 1920, 1080],
      ["tablet-10", 2560, 1440],
    ]) {
      for (const slide of playTabletSlides) {
        const buf = await renderer.render(
          buildTabletShowcaseSlideHtml({
            width,
            height,
            platform: "android-tablet",
            ...slide,
          }),
          width,
          height,
        );
        const rel = `google-play/${slot}/${slide.name}`;
        report.push({
          file: rel,
          ...writeNormalizedPng(join(outBase, rel), buf, { withAlpha: false }),
        });
      }
    }

    // 8. Google Play Wear OS Screenshots (384x384, 24-bit RGB PNG, strictly UI-only)
    for (const [srcName, dstName] of [
      ["wear-scoreboard.png", "01-live-scoreboard.png"],
      ["wear-rematch.png", "02-rematch.png"],
    ]) {
      const rel = `google-play/wear/${dstName}`;
      report.push({
        file: rel,
        ...writeNormalizedPng(
          join(outBase, rel),
          readFileSync(join(rawPlayDir, srcName)),
          { withAlpha: false },
        ),
      });
    }

    console.log(`Generated ${report.length} store visual assets:`);
    for (const item of report) {
      const kb = (item.bytes / 1024).toFixed(1);
      console.log(`  ${item.file} — ${item.width}x${item.height} (${kb} KB)`);
    }
  } finally {
    await renderer.close();
  }
}

await main();
