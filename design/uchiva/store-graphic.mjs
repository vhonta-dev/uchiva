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
const png = (file) =>
  `data:image/png;base64,${readFileSync(new URL(file, assets)).toString("base64")}`;
const mark = png("../../../../../public/icons/icon-192.png");
const graphic = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500" viewBox="0 0 1024 500">
  <title>Uchiva table tennis scoring</title>
  <defs>
    <clipPath id="phone"><rect x="564" y="58" width="216" height="384" rx="22"/></clipPath>
    <clipPath id="watch"><circle cx="861" cy="301" r="95"/></clipPath>
  </defs>
  <rect width="1024" height="500" fill="${colors.header}"/>
  <path d="M0 454L1024 379" stroke="${colors.headerText}" stroke-opacity=".22" stroke-width="2"/>
  <path d="M0 470L1024 395" stroke="${colors.headerText}" stroke-opacity=".08" stroke-width="2"/>
  <image href="${mark}" x="77" y="87" width="70" height="70"/>
  <text x="88" y="236" fill="${colors.headerText}" font-family="Helvetica, sans-serif" font-size="82" font-weight="700" letter-spacing="-2">Uchiva</text>
  <text x="91" y="284" fill="${colors.headerText}" font-family="Helvetica, sans-serif" font-size="26" font-weight="400">Table tennis scoring</text>
  <rect x="558" y="52" width="228" height="396" rx="28" fill="#0c1525" stroke="${colors.headerText}" stroke-opacity=".27"/>
  <image href="${png("phone-scoreboard.png")}" x="564" y="58" width="216" height="384" clip-path="url(#phone)"/>
  <circle cx="861" cy="301" r="101" fill="#0c1525" stroke="${colors.headerText}" stroke-opacity=".32" stroke-width="2"/>
  <image href="${png("wear-scoreboard.png")}" x="766" y="206" width="190" height="190" clip-path="url(#watch)"/>
</svg>`;
execFileSync(
  "rsvg-convert",
  ["--output", fileURLToPath(new URL("feature-graphic.png", assets))],
  { input: graphic },
);
