# Design

## Context

React, Android Compose, and SwiftUI currently own separate English strings. The web competition name suggestion and Android win-trend labels explicitly use English date formats. `apps/web/public/sw.js` also builds English notifications from structured push events. Android and Apple watch bridges carry error text in some replies, and the Live Activity has its own Xcode target and resources. These paths need explicit coverage alongside the main app views.

## Goals / Non-Goals

Make each runtime responsible for its own presentation. A single glossary should give translators context for terms such as _serve_, _rally_, _switch hands_, _courtside_, and _rematch_. Catalogs should be reviewable and checked for missing keys and mismatched parameters. Account, match, and protocol values remain language-neutral.

## Decisions

### Browser and background Web Push

Use React Intl with ICU messages, stable IDs, and a shared formatter under `apps/web/src/shared` for the dashboard and the Vite account-deletion entry point. Choose the active locale from an explicit browser-local preference, then the first supported language in `navigator.languages` (including regional aliases), then English. Set the document language, title, and the provider locale together. Keep the language choice available before sign-in. Pass the selected locale to the stats and competition formatters to replace hardcoded English and browser-default formatting where it would ignore the override. Keep device timezone behavior.

Store the language preference in same-origin IndexedDB so the service worker can read it with no app tab open. Package the notification catalog with the worker and keep the existing push event fields, including `kind`, IDs, and the optional scorer name. A missing or unreadable preference uses browser language matching and the same English fallback. Continue to show a valid notification when catalog lookup, preference lookup, or payload parsing fails. Use the same origin-wide preference on the public deletion page, including its initial HTML and accessible text. [React Intl](https://formatjs.github.io/docs/react-intl/) · [ICU messages](https://formatjs.github.io/docs/core-concepts/icu-syntax/)

### Android phone and Wear OS

Add default English resources and `values-uk` and `values-cs` strings and plurals to both Gradle modules. Resolve them through Compose resources or the relevant Android context for messages outside a composable. Pass IDs and parameters through state holders so a resumed surface can render after a locale change. Advertise the shipped phone languages through Android's per-app language settings on supported versions, and use platform device language preferences where app-specific settings are unavailable. Wear resolves its own resources from its configuration. Match the same preferences for date, number, and accessibility formatting without changing score or timer semantics. [Android app language preferences](https://developer.android.com/guide/topics/resources/app-languages) · [Compose resources](https://developer.android.com/develop/ui/compose/resources)

### iPhone, Apple Watch, and Live Activity

Add `uk` and `cs` to the Xcode project localizations and give each of the iPhone, Watch, and Live Activity targets its own String Catalog. Use explicit localized resources for SwiftUI titles, runtime format strings, and accessibility text. Views render typed state with each target's effective platform locale. Shared UchivaCore models stay semantic, while any presentation resources placed in the Swift package must resolve through its resource bundle. Translate first-party copy in the Lock Screen and Dynamic Island variants, including serve and match-point labels. [Apple String Catalogs](https://developer.apple.com/documentation/xcode/localizing-and-varying-text-with-a-string-catalog) · [Text and resource bundles](https://developer.apple.com/documentation/xcode/preparing-your-apps-text-for-translation)

### NestJS and paired-device contracts

Map stable API error codes to client messages at the presentation boundary. Where one existing code represents multiple actionable states, add an optional message key with an allowlisted set of typed interpolation parameters. Keep status codes and legacy English messages for older clients. A new client uses its own generic localized message for missing or unknown identifiers. Apply the same rule to errors from provider SDKs where Uchiva owns the UI, and keep diagnostic details out of first-party copy.

For Android Data Layer and Apple Watch Connectivity replies, carry the status, optional stable error identifier and safe parameters. Keep reading the existing structure and keep legacy messages for older peers. The receiving watch translates known states using its own locale and uses a generic localized retry message for unknown failures. Game IDs, scores, pending action IDs, and names retain their wire representation. The push payload and local Live Activity update path use event and state data the same way. This keeps localized scoring usable offline from bundled resources.

### Translation and verification

Use platform-native catalogs for resource lookup, pluralization, and accessibility tooling. Use the shared glossary to align meaning across formats, with translator comments for abbreviated watch text and dynamic placeholders. Check catalog coverage and parameter parity in CI. Review Ukrainian plural cases such as 1, 2, 5, and 21 and Czech cases such as 1, 2, 5, and fractional values where shown. Check typefaces and font fallbacks for Cyrillic and Czech diacritics on small and round displays. Preserve the grammatical role of a name with complete templates and keep names verbatim.

## Risks / Trade-offs

- Longer labels can hide controls or collide with the Wear OS bezel. Verify small phone widths, round watches, large accessibility text, and Live Activity layouts with both translations.
- Three platform catalog formats require coordinated edits. Keep the glossary and verification in version control and use each platform's translation workflow.
- Older peers may only supply English prose. Retain the old wire fields for compatibility and use a generic localized message on updated devices when no stable identifier is available.

## Migration Plan

Add the API and bridge identifiers compatibly before clients begin preferring them. Ship bundled resources within each client release. Verify both same-language and mixed-language pairs, with background alerts and offline scoring. There is no data migration. A client rollback restores its previous English presentation while retaining compatibility with the same game and session data.
