# Proposal

## Why

Uchiva's first-party interface is largely English across the browser, phones, and watches. Ukrainian and Czech players should be able to sign in, set up and score matches, and read results in their language on any Uchiva client.

## What Changes

- Ship English (`en`), Ukrainian (`uk`), and Czech (`cs`) on the responsive web app, Android phone, Wear OS, iPhone, and Apple Watch. Use English as the fallback.
- Use a browser-local language choice on web and platform language preferences on native devices. Each device renders its own text, including when a paired phone and watch use different languages.
- Translate first-party copy, accessibility strings, errors and recovery actions, Web Push alerts, the iPhone Live Activity, and the interactive account-deletion flow. Use locale-aware formatting and plural rules.
- Use stable error and event codes across the API and paired-device bridges. Add client catalogs and a shared glossary for competition and scoring terms.

## Capabilities

### New Capabilities

- `app-localization` covers language selection, translated app surfaces, localized formatting, and cross-device behavior.

### Modified Capabilities

None.

## Impact

- React dashboard, web admin UI, service worker, and account-deletion page in `apps/web`.
- Compose phone and Wear OS modules in `apps/android`. SwiftUI iPhone, Apple Watch, and Live Activity targets plus shared UchivaCore in `apps/apple`.
- NestJS error payloads where a user-facing condition lacks a stable code. No locale persistence is needed in PostgreSQL.
- First-release scope covers app workflows. Standalone showcase, privacy-policy prose, and store listings are outside the translation rollout. Review the showcase for any affected screenshots and copy.
