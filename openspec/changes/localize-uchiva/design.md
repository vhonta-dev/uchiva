# Design

## Context

React, Android Compose, and SwiftUI currently own separate English strings. The web competition name suggestion and Android/iOS win-trend labels explicitly use English date formats. `apps/web/public/sw.js` also builds English notifications from structured push events. Android and Apple watch bridges carry error text in some replies, and the Live Activity has its own Xcode target and resources without an App Group. These paths need explicit coverage alongside the main app views.

## Goals / Non-Goals

Make each runtime responsible for its own presentation across eight languages: English (`en`), Ukrainian (`uk`), Czech (`cs`), Slovak (`sk`), Polish (`pl`), German (`de`), French (`fr`), and Spanish (`es`). Provide an in-app language picker on each client showing each language's flag (with the UK flag for English) so a player can switch to any supported language or restore automatic system/browser matching at any time. A single glossary gives translators context for terms such as _serve_, _rally_, _switch hands_, _courtside_, and _rematch_. Catalogs are reviewable and checked in CI for missing keys and mismatched parameters. Account, match, and protocol values remain language-neutral.

## Decisions

### Language registry and flag picker

Define the canonical ordered language list across all clients: English (`en`, UK flag), Ukrainian (`uk`, Ukrainian flag), Czech (`cs`, Czech flag), Slovak (`sk`, Slovak flag), Polish (`pl`, Polish flag), German (`de`, German flag), French (`fr`, French flag), and Spanish (`es`, Spanish flag), plus an automatic System/Browser default choice. Show each language in its native endonym alongside its flag (using crisp inline SVG flags on web so every OS/browser renders flags reliably, and native flag glyphs on Android and Apple platforms). Place the picker on the sign-in screen and inside the app chrome/account menu on web, Android phone, and iPhone, and inside the hub/actions settings on Wear OS and Apple Watch.

### Browser and background Web Push

Use React Intl with ICU messages, stable IDs, and a shared formatter under `apps/web/src/shared/i18n` for the dashboard and the `/account/deletion` flow. Choose the active locale from an explicit browser-local preference, then the first supported language in `navigator.languages` (including regional aliases such as `cs-CZ`, `uk-UA`, `sk-SK`, `pl-PL`, `de-AT`, `fr-CA`, `es-MX`, `en-GB`), then English. Set `document.documentElement.lang`, `document.title`, and the `IntlProvider` locale together. Keep the flag picker available before sign-in, in the dashboard header/navigation, and on `/account/deletion`. Pass the selected locale to all date, time, number, percentage, duration, weekday, and trend formatters. Keep device timezone behavior.

Store the language preference in same-origin IndexedDB (and mirror it in `localStorage` for synchronous first-paint initialization) so the service worker can read it with no app tab open. Package the notification catalog for all eight languages with the worker and keep the existing push event fields, including `kind`, IDs, and the optional scorer name. A missing or unreadable preference uses browser language matching and the same English fallback. Continue to show a valid notification when catalog lookup, preference lookup, or payload parsing fails. Also localize the static `/delete-account` page via a tiny progressive script reading the same preference. [React Intl](https://formatjs.github.io/docs/react-intl/) · [ICU messages](https://formatjs.github.io/docs/core-concepts/icu-syntax/)

### Android phone and Wear OS

Add default English resources (`values/strings.xml`) and localized `values-uk`, `values-cs`, `values-sk`, `values-pl`, `values-de`, `values-fr`, and `values-es` strings and `<plurals>` to both Gradle modules. Resolve them through Compose resources or a locale-wrapped Android context for messages outside a composable. Pass resource/message identifiers and parameters through state holders so a resumed surface or locale change re-renders immediately. Advertise all eight shipped phone languages through Android's `android:localeConfig` on API 33+ and provide an in-app language picker with flags (persisted locally and synced with `LocaleManager` on API 33+) on both sign-in and the account menu so players on every supported Android version can switch to any language. Wear OS resolves its own resources from its local override or system configuration and provides a compact flag picker in the hub/actions list, respecting round-screen geometry. Match the effective locale for date, number, and accessibility formatting without changing score or timer semantics. [Android app language preferences](https://developer.android.com/guide/topics/resources/app-languages) · [Compose resources](https://developer.android.com/develop/ui/compose/resources)

### iPhone, Apple Watch, and Live Activity

Add `uk`, `cs`, `sk`, `pl`, `de`, `fr`, and `es` alongside `en` in the Xcode project `knownRegions` and give each of the iPhone, Watch, and Live Activity targets its own String Catalog (`Localizable.xcstrings`). Use a shared locale store (`UserDefaults`-backed override defaulting to system locale) and an explicit localization helper resolving `String(localized:table:bundle:locale:)` with the selected locale so switching languages in the in-app flag picker updates all SwiftUI views, formatters, and accessibility text immediately without requiring a relaunch. Shared UchivaCore models stay semantic and language-neutral. Because `UchivaLiveActivity` has no App Group entitlement (preserving existing signing profiles), pass the optional selected `languageCode` and semantic finish state inside `UchivaLiveActivityAttributes.ContentState` so the Lock Screen and Dynamic Island render in the player's selected language (or device locale when automatic). [Apple String Catalogs](https://developer.apple.com/documentation/xcode/localizing-and-varying-text-with-a-string-catalog) · [Text and resource bundles](https://developer.apple.com/documentation/xcode/preparing-your-apps-text-for-translation)

### NestJS and paired-device contracts

Map stable API error codes to client messages at the presentation boundary. Where one existing code represents multiple actionable states (such as `INVALID_ROSTER`, `INVALID_GAME_PLAYERS`, `INVALID_AVATAR`, `NOT_GAME_PARTICIPANT`, `STALE_GAME_HISTORY`, `INVALID_INPUT`, etc.), add an optional `messageKey` with an allowlisted set of typed `params`. Keep HTTP status codes and legacy English `message` fields for older clients. Also include structured undo/redo target metadata (`kind`, optional `playerId`) alongside the legacy `label` so watch and phone clients never depend on matching English prefixes such as `"Point for "` or `"Abandon game"`. New clients use their own generic localized message for missing or unknown identifiers, and apply the same rule to provider SDK errors while keeping diagnostic details out of first-party copy.

For Android Data Layer and Apple Watch Connectivity replies, carry the status, optional stable error identifier (`code` / `messageKey`), and safe parameters while keeping legacy `message` fields for older peers. The receiving watch translates known states using its own locale and uses a generic localized retry message for unknown failures. Game IDs, scores, pending action IDs, and names retain their wire representation. The push payload and local Live Activity update path use structured event and state data the same way, keeping localized scoring usable offline from bundled resources.

### Translation and verification

Use platform-native catalogs for resource lookup, pluralization, and accessibility tooling. Maintain a shared eight-language glossary (`docs/localization/glossary.md`) with translator context for abbreviated watch text and dynamic placeholders. Run an automated catalog parity check in `npm run check` covering Web ICU catalogs, Service Worker notifications, Android mobile & Wear XML resources, and Apple `.xcstrings` catalogs to verify zero missing keys and matching placeholder arguments across all eight languages. Review Slavic plural rules (Ukrainian, Czech, Slovak, Polish: `one`, `few`, `many`, `other`) as well as German, French, and Spanish pluralization and expanded string lengths on narrow phones, round watches, and Live Activities. Preserve the grammatical role of a name with complete templates and keep player/competition names verbatim.

## Risks / Trade-offs

- Longer labels (especially German, Ukrainian, French, and Spanish) can hide controls or collide with the Wear OS bezel. Verify small phone widths, round watches, large accessibility text, and Live Activity layouts across languages.
- Three platform catalog formats across eight languages require strict automated checking. Keep the glossary and automated verification script in `npm run check` so drift is caught immediately.
- Older peers may only supply English prose. Retain the old wire fields for compatibility and use a generic localized message on updated devices when no stable identifier is available.

## Migration Plan

Add the API and bridge identifiers compatibly before clients begin preferring them. Ship bundled resources within each client release. Verify both same-language and mixed-language pairs, background alerts, offline scoring, and in-app language switching. There is no database migration. A client rollback restores its previous English presentation while retaining compatibility with the same game and session data.
