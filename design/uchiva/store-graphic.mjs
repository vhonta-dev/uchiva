import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const { colors } = JSON.parse(
  readFileSync(new URL("tokens.json", import.meta.url), "utf8"),
);
const assets = new URL(
  "../../apps/web/src/pages/about/public/google-play/",
  import.meta.url,
);
const image = (url, format) =>
  `data:image/${format};base64,${readFileSync(url).toString("base64")}`;
const png = (file) => image(new URL(file, assets), "png");
const background = image(
  new URL("store-background.jpg", import.meta.url),
  "jpeg",
);
const mark = image(new URL("glyph.svg", import.meta.url), "svg+xml");
const graphic = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500" viewBox="0 0 1024 500">
  <title>Uchiva table tennis scoring</title>
  <defs>
    <clipPath id="phone"><rect x="570" y="58" width="210" height="373.33" rx="20"/></clipPath>
    <clipPath id="watch"><circle cx="851" cy="309" r="94"/></clipPath>
    <filter id="shadow" x="-40%" y="-30%" width="180%" height="180%">
      <feGaussianBlur in="SourceAlpha" stdDeviation="13"/><feOffset dx="4" dy="11"/>
      <feComponentTransfer><feFuncA type="linear" slope="0.5"/></feComponentTransfer>
      <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <image href="${background}" width="1024" height="500" preserveAspectRatio="xMidYMid slice"/>
  <image href="${mark}" x="119" y="79" width="71.28" height="71.28"/>
  <text x="128" y="213" fill="${colors.headerText}" font-family="Helvetica, sans-serif" font-size="84" font-weight="700" letter-spacing="-2.6">Uchiva</text>
  <text x="132" y="253" fill="${colors.headerText}" font-family="Helvetica, sans-serif" font-size="26" font-weight="400">Table tennis scoring</text>
  <g filter="url(#shadow)">
    <rect x="564" y="52" width="222" height="385.33" rx="26" fill="#0c1525" stroke="#94a3b8" stroke-opacity=".4"/>
    <image href="${png("phone-scoreboard.png")}" x="570" y="58" width="210" height="373.33" clip-path="url(#phone)"/>
  </g>
  <g filter="url(#shadow)">
    <circle cx="851" cy="309" r="100" fill="#0c1525" stroke="#a5b2c7" stroke-opacity=".5" stroke-width="1.5"/>
    <image href="${png("wear-scoreboard.png")}" x="757" y="215" width="188" height="188" clip-path="url(#watch)"/>
  </g>
</svg>`;
const output = fileURLToPath(new URL("feature-graphic.png", assets));
execFileSync("rsvg-convert", ["--output", output], { input: graphic });
execFileSync("cjpeg", [
  "-quality",
  "95",
  "-outfile",
  fileURLToPath(
    new URL("../../docs/release/assets/feature-graphic.jpg", import.meta.url),
  ),
  output,
]);
