# Proposal

## Why

The Ping Pong name describes the first supported sport but does not fit the broader identity planned for the platform. Adopting Uchiva before the Google Play launch lets the hosted service and both Android apps move to the new identity while preserving existing accounts and competition history.

## What Changes

- Adopt Uchiva across the responsive web dashboard, public showcase, Android phone, Wear OS, backend metadata, developer tooling, and active documentation. Present it as an open-source sports scoring, match tracking, and competition management platform that currently supports table tennis.
- Keep the original paddle artwork and existing visual design. Rename the shared theme to Uchiva Design System and remove franchise branding.
- **BREAKING** Make `https://uchiva.vhonta.dev` the production application-session origin. Plan for browser reauthentication and web push resubscription. Validate legacy clients independently before deciding when to retire the old hostname.
- **BREAKING** Give both Android apps the application ID `dev.vhonta.uchiva`. Existing users install both apps as a new pair and sign in again on the phone. Phone OAuth uses `dev.vhonta.uchiva:/oauth/callback`.
- Prepare package, CI, and repository references for `vitaliihonta/uchiva`. Document the gated Cloudflare migration, GitHub rename, APK transition, and rollback.
- Preserve scoring and API behavior, invitation-only access, the data and signing resources behind the current deployment, the BSD 3-Clause license, and historical records. There is no application architecture or database schema change.

## Capabilities

### New Capabilities

- `product-identity` covers the Uchiva identity in public and signed-in surfaces, web install and notifications, and the original visual design.

### Modified Capabilities

- `application-sessions` defines sign-in and session behavior at the new origin and from the newly installed Android phone app.
- `player-registration` preserves private sign-in and returns existing players to their original profiles and records at cutover.
- `wear-game-scoreboard` defines the paired installation requirements for discovery and scoring after the application ID changes.
- `wear-voice-scoring` updates the design system identified by the voice feedback requirement.

## Impact

- Web changes span Vite entry pages, showcase assets, installable web metadata and service worker, and browser session and push setup.
- Both Android Gradle modules, Kotlin package trees, manifests, tests, and install tooling change. The phone still owns authenticated API access for its paired watch.
- NestJS and the Worker keep the existing HTTP and storage boundaries. Public origins and brand-facing metadata change, while D1, private R2, Durable Objects, and secrets stay on the existing deployment.
- Workspaces, lockfile, Docker and Wrangler build references, GitHub Actions, and release documentation follow the new naming. Production configuration changes, the remote rename, and publication require separate authorization.
