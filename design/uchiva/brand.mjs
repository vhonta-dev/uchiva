import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// The same silhouette and colors supply the web, Apple and Android artwork.
const { colors } = JSON.parse(
  readFileSync(new URL("tokens.json", import.meta.url), "utf8"),
);
// The two pieces leave a real transparent diagonal cut through the blade.
const paddle =
  "M52 17C61.352 17 69.15 21.47 73.695 28.351C57.548 38.334 39.684 45.642 26.245 46.9C26.082 45.642 26 44.342 26 43C26 28.5 37 17 52 17Z M76.739 34.737C77.561 37.326 78 40.103 78 43C78 54.5 72 63 60 67L62 83Q62.4 87 58.2 87H45.8Q41.6 87 42 83L44 67C36.297 64.432 31.067 60.011 28.308 54.131C43.198 52.135 60.119 45.418 76.739 34.737Z";
const ball = "M92.6 21 A6.6 6.6 0 1 1 79.4 21 A6.6 6.6 0 1 1 92.6 21Z";
const rotation = "rotate(42 52 54)";
const svg = (
  rounded,
  transparent = false,
) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108">
  <title>Uchiva</title>
  ${transparent ? "" : `<rect width="108" height="108" rx="${rounded ? 23 : 0}" fill="${colors.header}" />\n  `}<path d="${paddle}" transform="${rotation}" fill="${colors.headerText}" />
  <path d="${ball}" fill="${colors.rose}" />
</svg>\n`;

const output = (path) => fileURLToPath(new URL(path, import.meta.url));
writeFileSync(output("mark.svg"), svg(true));
writeFileSync(output("glyph.svg"), svg(false, true));
const raster = (path, size, rounded = false) => {
  execFileSync(
    "rsvg-convert",
    [
      "--width",
      String(size),
      "--height",
      String(size),
      "--output",
      output(path),
    ],
    {
      input: svg(rounded),
    },
  );
};

raster("../../apps/web/public/uchiva.png", 64, true);
for (const [file, size] of [
  ["icon-192.png", 192],
  ["icon-512.png", 512],
  ["apple-touch-icon.png", 180],
]) {
  raster(`../../apps/web/public/icons/${file}`, size);
}
raster(
  "../../apps/android/mobile/src/main/res/drawable/uchiva_mark.png",
  64,
  true,
);
for (const target of ["iPhone", "Watch"]) {
  const assets = `../../apps/apple/${target}/Assets.xcassets`;
  raster(`${assets}/UchivaMark.imageset/uchiva-mark.png`, 64, true);
  raster(`${assets}/AppIcon.appiconset/uchiva-app-icon.png`, 1024);
}

const vector = (
  size,
  monochrome = false,
) => `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${size}dp"
    android:height="${size}dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <group android:pivotX="54" android:pivotY="54" android:scaleX="${monochrome ? 1 : 0.63}" android:scaleY="${monochrome ? 1 : 0.63}">
        <group android:pivotX="52" android:pivotY="54" android:rotation="42">
            <path android:fillColor="${colors.headerText}" android:pathData="${paddle}" />
        </group>
        <path android:fillColor="${monochrome ? colors.headerText : colors.rose}" android:pathData="${ball}" />
    </group>
</vector>\n`;
for (const target of ["mobile", "wear"]) {
  const resources = `../../apps/android/${target}/src/main/res/drawable`;
  writeFileSync(
    output(`${resources}/uchiva_launcher_foreground.xml`),
    vector(108),
  );
  writeFileSync(
    output(`${resources}/uchiva_launcher_background.xml`),
    `<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="${colors.header}" />
</shape>\n`,
  );
}
writeFileSync(
  output("../../apps/android/wear/src/main/res/drawable/ic_live_game.xml"),
  vector(24, true),
);
