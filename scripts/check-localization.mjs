import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const LOCALES = ["en", "uk", "cs", "sk", "pl", "de", "fr", "es"];
const NON_DEFAULT_LOCALES = LOCALES.filter((locale) => locale !== "en");

function extractIcuVars(message) {
  const vars = new Set();
  let depth = 0;
  let token = "";
  let readingName = false;
  for (let i = 0; i < message.length; i++) {
    const ch = message[i];
    if (ch === "{") {
      if (depth === 0) {
        readingName = true;
        token = "";
      }
      depth++;
    } else if (ch === "}") {
      if (readingName && depth === 1 && token.trim()) {
        vars.add(token.trim());
      }
      readingName = false;
      depth = Math.max(0, depth - 1);
    } else if (readingName && depth === 1) {
      if (ch === "," || ch === " ") {
        if (token.trim()) vars.add(token.trim());
        readingName = false;
      } else {
        token += ch;
      }
    }
  }
  return [...vars].sort();
}

function checkWebCatalogs() {
  const dir = resolve(ROOT, "apps/web/src/shared/i18n/messages");
  const enPath = resolve(dir, "en.json");
  const en = JSON.parse(readFileSync(enPath, "utf8"));
  const enKeys = Object.keys(en).sort();
  assert.ok(enKeys.length > 0, "Web en.json must not be empty");

  for (const locale of NON_DEFAULT_LOCALES) {
    const path = resolve(dir, `${locale}.json`);
    assert.ok(existsSync(path), `Missing web catalog: ${path}`);
    const catalog = JSON.parse(readFileSync(path, "utf8"));
    const keys = Object.keys(catalog).sort();
    const missing = enKeys.filter((key) => !Object.hasOwn(catalog, key));
    const extra = keys.filter((key) => !Object.hasOwn(en, key));
    assert.deepEqual(
      missing,
      [],
      `Web ${locale}.json missing keys: ${missing.join(", ")}`,
    );
    assert.deepEqual(
      extra,
      [],
      `Web ${locale}.json extra keys: ${extra.join(", ")}`,
    );
    for (const key of enKeys) {
      const value = catalog[key];
      assert.equal(
        typeof value,
        "string",
        `Web ${locale}.json key "${key}" must be a string`,
      );
      assert.ok(
        value.trim().length > 0,
        `Web ${locale}.json key "${key}" must not be blank`,
      );
      const expectedVars = extractIcuVars(en[key]);
      const actualVars = extractIcuVars(value);
      assert.deepEqual(
        actualVars,
        expectedVars,
        `Web ${locale}.json key "${key}" placeholder mismatch`,
      );
    }
  }
  console.log(
    `✓ Web ICU catalogs verified (${LOCALES.length} locales × ${enKeys.length} keys)`,
  );
}

function checkServiceWorkerCatalog() {
  const swPath = resolve(ROOT, "apps/web/public/sw.js");
  const source = readFileSync(swPath, "utf8");
  for (const locale of LOCALES) {
    assert.match(
      source,
      new RegExp(`\\b${locale}:\\s*\\{`),
      `sw.js missing PUSH_MESSAGES entry for "${locale}"`,
    );
  }
  console.log(
    `✓ Service worker push catalog verified (${LOCALES.length} locales)`,
  );
}

function parseAndroidStrings(xml) {
  const strings = new Map();
  const plurals = new Map();
  for (const match of xml.matchAll(
    /<string\s+[^>]*name="([^"]+)"([^>]*)>([\s\S]*?)<\/string>/g,
  )) {
    const [, name, attrs, body] = match;
    if (attrs.includes('translatable="false"')) continue;
    strings.set(name, body);
  }
  for (const match of xml.matchAll(
    /<plurals\s+[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/plurals>/g,
  )) {
    const [, name, body] = match;
    const quantities = new Map();
    for (const item of body.matchAll(
      /<item\s+quantity="([^"]+)">([\s\S]*?)<\/item>/g,
    )) {
      quantities.set(item[1], item[2]);
    }
    plurals.set(name, quantities);
  }
  return { strings, plurals };
}

function extractFormatSpecifiers(text) {
  const matches = [
    ...text.matchAll(/%(?:(\d+)\$)?[-#+ 0,(]*(?:\d+)?(?:\.\d+)?([a-zA-Z])/g),
  ];
  return matches
    .filter((m) => m[0] !== "%%")
    .map((m, idx) => `${m[1] ?? idx + 1}:${m[2]}`)
    .sort();
}

function checkAndroidModule(moduleName) {
  const resDir = resolve(ROOT, `apps/android/${moduleName}/src/main/res`);
  const basePath = resolve(resDir, "values/strings.xml");
  if (!existsSync(basePath)) {
    throw new Error(`Missing Android base strings.xml: ${basePath}`);
  }
  const base = parseAndroidStrings(readFileSync(basePath, "utf8"));
  const baseStringKeys = [...base.strings.keys()].sort();
  const basePluralKeys = [...base.plurals.keys()].sort();

  for (const locale of NON_DEFAULT_LOCALES) {
    const locPath = resolve(resDir, `values-${locale}/strings.xml`);
    assert.ok(
      existsSync(locPath),
      `Missing Android ${moduleName} ${locale}: ${locPath}`,
    );
    const loc = parseAndroidStrings(readFileSync(locPath, "utf8"));
    const missingStrings = baseStringKeys.filter((k) => !loc.strings.has(k));
    const missingPlurals = basePluralKeys.filter((k) => !loc.plurals.has(k));
    assert.deepEqual(
      missingStrings,
      [],
      `Android ${moduleName} values-${locale} missing strings: ${missingStrings.join(", ")}`,
    );
    assert.deepEqual(
      missingPlurals,
      [],
      `Android ${moduleName} values-${locale} missing plurals: ${missingPlurals.join(", ")}`,
    );
    for (const key of baseStringKeys) {
      const expected = extractFormatSpecifiers(base.strings.get(key));
      const actual = extractFormatSpecifiers(loc.strings.get(key));
      assert.deepEqual(
        actual,
        expected,
        `Android ${moduleName} values-${locale} string "${key}" format specifier mismatch`,
      );
    }
    for (const key of basePluralKeys) {
      const locItems = loc.plurals.get(key);
      assert.ok(
        locItems.has("other"),
        `Android ${moduleName} values-${locale} plural "${key}" missing "other"`,
      );
    }
  }
  console.log(
    `✓ Android :${moduleName} strings verified (${LOCALES.length} locales × ${baseStringKeys.length} strings, ${basePluralKeys.length} plurals)`,
  );
}

function checkAppleCatalog(targetDir) {
  const catalogPath = resolve(
    ROOT,
    `apps/apple/${targetDir}/Localizable.xcstrings`,
  );
  assert.ok(
    existsSync(catalogPath),
    `Missing Apple String Catalog: ${catalogPath}`,
  );
  const catalog = JSON.parse(readFileSync(catalogPath, "utf8"));
  const entries = Object.entries(catalog.strings ?? {});
  assert.ok(entries.length > 0, `Apple ${targetDir} catalog must not be empty`);

  for (const [key, entry] of entries) {
    const localizations = entry?.localizations ?? {};
    for (const locale of LOCALES) {
      const loc = localizations[locale];
      if (locale === "en" && !loc) continue; // sourceLanguage key itself is English default
      assert.ok(
        loc,
        `Apple ${targetDir} Localizable.xcstrings key "${key}" missing locale "${locale}"`,
      );
      const hasValue =
        typeof loc.stringUnit?.value === "string" ||
        Boolean(loc.variations?.plural);
      assert.ok(
        hasValue,
        `Apple ${targetDir} Localizable.xcstrings key "${key}" locale "${locale}" missing translation value`,
      );
    }
  }
  console.log(
    `✓ Apple ${targetDir} String Catalog verified (${LOCALES.length} locales × ${entries.length} entries)`,
  );
}

const args = new Set(process.argv.slice(2));
const onlyWeb = args.has("--web-only");

checkWebCatalogs();
checkServiceWorkerCatalog();

if (!onlyWeb) {
  checkAndroidModule("mobile");
  checkAndroidModule("wear");
  checkAppleCatalog("iPhone");
  checkAppleCatalog("LiveActivity");
  checkAppleCatalog("Watch");
}
