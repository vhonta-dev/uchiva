import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// The same silhouette and colors supply the web, Apple and Android artwork.
const { colors } = JSON.parse(
  readFileSync(new URL("tokens.json", import.meta.url), "utf8"),
);
const paddle =
  "M47 22 C58 22 67 31 67 43 C67 54 61 62 54 64 L54 79 Q54 82 51 82 H45 Q42 82 42 79 L42 64 C34 61 27 53 27 43 C27 31 36 22 47 22Z";
const ball = "M82 28 A6 6 0 1 1 70 28 A6 6 0 1 1 82 28Z";
const rotation = "rotate(36 47 52)";
const svg = (
  rounded,
) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108">
  <title>Uchiva</title>
  <rect width="108" height="108" rx="${rounded ? 20 : 0}" fill="${colors.header}" />
  <path d="${paddle}" transform="${rotation}" fill="${colors.headerText}" />
  <path d="${ball}" fill="${colors.rose}" />
</svg>\n`;

const output = (path) => fileURLToPath(new URL(path, import.meta.url));
writeFileSync(output("mark.svg"), svg(true));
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
    <group android:pivotX="54" android:pivotY="54" android:scaleX="${monochrome ? 1 : 0.84}" android:scaleY="${monochrome ? 1 : 0.84}">
        <group android:pivotX="47" android:pivotY="52" android:rotation="36">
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
