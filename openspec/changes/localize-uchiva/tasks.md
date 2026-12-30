# Tasks

## 1. Shared terminology and NestJS contract

- [x] 1.1 Inventory first-party messages, user-facing errors, and accessibility text by surface. Deliver an eight-language glossary (`en`, `uk`, `cs`, `sk`, `pl`, `de`, `fr`, `es`) with translation context for scoring and roster terms.
- [x] 1.2 Add stable error identifiers (`messageKey` and allowlisted `params`) and structured undo/redo metadata where needed. Verify through API tests that status codes and legacy fields remain compatible and that no translated presentation text is required from the API.

## 2. Web

- [x] 2.1 Set up React Intl, browser and override locale selection, flag language picker (UK flag for English), document metadata, and automated catalog checks across all eight languages. Verify language changes, reload, browser-default reset, regional variants, and English fallback.
- [x] 2.2 Localize dashboard and admin UI, errors, date and statistic formatting, and the public deletion flow. Exercise sign-in, a complete match, and verified deletion on a test account across languages.
- [x] 2.3 Package eight-language notification translations with the service worker and read the selected locale from shared IndexedDB browser storage. Verify switch-hands and scorer-takeover notifications with all app tabs closed and with no saved preference.
- [x] 2.4 Run web type and production builds, including `build:about`. Review the public showcase and capture localized screenshots (with English, Ukrainian, and Czech as the main showcases) with fictional players.

## 3. Android phone

- [x] 3.1 Add localized resources for all eight languages, `android:localeConfig`, in-app flag language picker (UK flag for English), and locale-aware formatting. Run Android phone lint and build, and verify English fallback and locale changes.
- [x] 3.2 Move phone UI, accessibility copy, and API error presentation to resources. Verify sign-in, competition setup, scoring, and stats across translations with large text.
- [x] 3.3 Add and verify stable error identifiers in phone-to-watch bridge replies while retaining compatibility with older watches.

## 4. Wear OS

- [x] 4.1 Localize the hub, invitations, setup, scoring, final score, accessibility, and recovery messages across all eight languages and add an in-app flag language picker. Run Wear OS lint and build and verify legibility on a small round display.
- [x] 4.2 Translate bridge failures on the watch. Exercise a mixed-language pair, a network loss with queued scoring, and an older phone reply with no recognized error identifier.

## 5. iPhone and Live Activity

- [x] 5.1 Add iPhone and Live Activity String Catalogs covering all eight languages, project localizations, in-app flag language picker (UK flag for English), and locale-aware formatting. Verify each target finds its own resources and renders translations with clean glyph coverage.
- [x] 5.2 Localize iPhone workflows, accessibility strings, API errors, and system-facing first-party copy. Run iPhone XCTest and verify registration, scoring, stats, and replay across languages.
- [x] 5.3 Verify the localized Live Activity on the Lock Screen and Dynamic Island and keep Watch Connectivity errors backward-compatible. Run shared Swift package tests.

## 6. Apple Watch

- [x] 6.1 Localize the Apple Watch target catalog for all eight languages, add an in-app flag language picker, and map paired-device errors locally. Build the watch scheme and check setup, scoring, correction, and offline recovery with a differently localized iPhone.

## 7. Cross-client verification

- [ ] 7.1 With fictional players, complete one shared game across web, both phones, and both watches with mixed languages. Verify score, serve, correction, and final result, unchanged names, localized background alerts, and English fallback.
- [ ] 7.2 Review translations across all eight languages, including plural forms, narrow layouts, accessibility focus order, and app terminology. Run `npm run check` and the platform build checks from the repository guides, and open a draft PR with localized screenshots (English, Ukrainian, and Czech as the main showcases).
