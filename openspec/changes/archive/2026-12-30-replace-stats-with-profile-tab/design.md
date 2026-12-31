# Design

## Context

See [proposal.md](proposal.md) for product motivation and scope, and the delta specs under `specs/` for normative behavior.

Today, web (`apps/web`), Android (`apps/android/mobile`), and iPhone/iPad (`apps/apple/iPhone`) all expose `Competitions`, `Players`, and `Stats` in top-level navigation. Own-profile editing (display name and avatar) lives inside `Players`, while `Stats` exclusively renders per-opponent head-to-head analytics backed by `GET /api/stats/opponents`, `GET /api/stats/head-to-head`, and `GET /api/stats/head-to-head/games` (all gated by the `analytics.head_to_head` baseline capability). There is no overall personal stats endpoint yet.

## Goals / Non-Goals

**Goals:**
- Define a lightweight, authenticated personal stats summary endpoint backed by existing PostgreSQL views with zero schema migrations.
- Replace the top-level `Stats` navigation destination with `Profile` across web, Android, and iPhone/iPad while keeping Head-to-Head Stats reachable from both Profile and accepted friend rows.
- Consolidate own-profile editing in `Profile` and keep `Players` focused on friends, requests, and player search.
- Preserve existing session, avatar authorization, localization, Courtside Lock, and watch-pairing contracts.

**Non-Goals:**
- Implementing an Achievements system or achievements UI block.
- Changing Wear OS Data Layer or Apple Watch Connectivity protocols.
- Changing Head-to-Head analytics formulas, pagination, or `analytics.head_to_head` entitlement rules.
- Introducing new PostgreSQL tables or altering `available_competition_games`.

## Decisions

### 1. Client-to-API Contract: `GET /api/stats/summary`

**Decision:** Add `GET /api/stats/summary` to `StatsController` in `apps/backend/src/stats`.

- **Authentication & authorization:** Protected by `@VerifiedPlayer()` and `PlayersService.resolvePlayer(identity)` (enforcing an active Uchiva session and approved player profile). Does **not** call `EntitlementsService.requireCapability(HEAD_TO_HEAD)` so every approved registered player always has access to their Profile summary.
- **Data ownership & PostgreSQL query:** NestJS owns persistence and queries PostgreSQL over verified TLS using the runtime role via Kysely (`StatsDao.playerSummary(viewerId)`). The query reads `available_competition_games` where `(first_player_id = viewerId OR second_player_id = viewerId) AND status = 'finished'`, ordered by `created_at DESC, id DESC`:
  - Counts finished games against both registered players and competition guests (`available_competition_games` already excludes pending/completed account deletions, and `status = 'finished'` excludes in-progress and abandoned games).
  - Computes `wins` (`winner_id = viewerId`), `losses` (`winner_id <> viewerId`), `totalGames` (`wins + losses`), and `winRate` (`totalGames > 0 ? wins / totalGames : null`).
  - Computes `currentStreak` from the newest-first sequence of outcomes until the outcome flips (`{ outcome: "win" | "loss", count: number } | null`).
  - Computes `recentForm` as up to the first 5 outcomes (`("W" | "L")[]`, newest first).
- **Response payload (`200 OK`, private / non-storable):**

  ```json
  {
    "wins": 14,
    "losses": 6,
    "totalGames": 20,
    "winRate": 0.7,
    "currentStreak": { "outcome": "win", "count": 3 },
    "recentForm": ["W", "W", "L", "W", "W"]
  }
  ```

  For zero finished games: `{ "wins": 0, "losses": 0, "totalGames": 0, "winRate": null, "currentStreak": null, "recentForm": [] }`.
- **Failure handling:** Returns `401` on invalid/expired session and `403` on unapproved account. Client Profile screens fetch summary stats independently of self-profile and friendships so a summary failure renders an inline retryable error in the statistics card without hiding the identity card or friends preview.

**Alternatives considered:**
- _Embedding stats inside `GET /api/me`_: Rejected because `/api/me` is called on every app bootstrap/session refresh across all tabs and auth flows; keeping stats on `GET /api/stats/summary` avoids coupling auth bootstrap latency to game-history queries and allows independent invalidation/retry.
- _Aggregating head-to-head endpoints on the client_: Rejected because head-to-head excludes competition guests and would cause N+1 requests per opponent.

### 2. Navigation & Stack Architecture Across Clients

**Decision:** Replace `Stats` with `Profile` in top-level navigation and push Head-to-Head Stats as a secondary destination from `Profile` and `Players`.

- **Web (`apps/web`):**
  - `src/app/navigation.tsx`: Update `sections` to `/competitions`, `/players`, `/profile` (applied to desktop sidebar, mobile hamburger menu on non-tabbed screens, and mobile tab bar). Remove the signed-in top-bar account popover icon, header Language/Sign-out buttons, and sidebar Switch-hands/Admin controls so signed-in settings live in `Profile` (retain Language/Sign-out on pre-registration/sign-in screens and mobile hamburger navigation when `!showTabs`).
  - `src/app/main.tsx`: Register `/profile` route (`ProfilePage`) and retain `/stats` (`StatsPage`).
  - `src/pages/stats`: Read optional `?opponent=<uuid>` search param on mount/change. If the opponent has finished games with the viewer, pre-select them; if the opponent is an accepted friend with zero finished games together, render an empty state naming that friend instead of an error or silently falling back to an unrelated opponent.
  - `src/pages/profile`: New FSD slice (`api/stats-summary.ts`, `ui/profile-page.tsx`, `ui/profile-editor.tsx`, `ui/avatar-crop.tsx`). Move `ProfileEditor` and `AvatarCrop` into `pages/profile` and open editing from the top-right `Edit` button or tapping the identity card. Render grouped `Settings` (`LanguagePicker`, `SwitchHandsAlerts`, and owner `Account administration` link) and `Account` (`Privacy policy`, `Delete account`) cards below `Friends`, plus a destructive `Sign out` button guarded by a confirmation dialog.
  - `src/pages/players`: Remove the self-profile editing panel; make accepted friend rows navigate to `/stats?opponent=<id>`.
- **Android (`apps/android/mobile`):**
  - `app/UchivaViewModel.kt` & `app/UchivaScreen.kt`: Replace `Page.Stats` in `tabDestinations` with `Page.Profile`. Retain `Page.Stats` as a pushed detail destination alongside a `statsReturnPage` (defaulting to `Page.Profile`, or `Page.Players` when opened by tapping a friend from `Players`).
  - Remove `AccountMenuButton` from top-level `TopAppBar.actions` on all signed-in tabs. Show a back arrow in the `TopAppBar` when viewing pushed Head-to-Head Stats (and wire `BackHandler` to return to `statsReturnPage`, or close a `statsGame` detail first), and suppress tabs/back while Courtside Lock is active.
  - Add `ui/profile/ProfileScreen.kt` and `ProfileStatsState` (calling `GET /api/stats/summary` via `StatsApi` / `HttpTransport`), hosting `ProfileEditor` and `AvatarCropDialog` triggered by the top-bar `Edit` action or identity card tap, plus grouped `Settings` (`Language` row opening `LanguagePickerDialog`), `Account` (`Privacy policy`, `Delete account`), and a destructive `Sign out` button with `AlertDialog` confirmation below `Friends`.
  - Update `ui/players/Directory.kt` to remove the self-profile card and make accepted friend rows clickable to open Head-to-Head Stats pre-selected to that friend.
  - Update `ui/stats/StatsScreenState.kt` and `StatsScreen.kt` to accept an optional requested opponent (`id`, `displayName`) and display a clear empty state when that friend has no finished games against the viewer.
- **iPhone / iPad (`apps/apple/iPhone`):**
  - `Dashboard.swift`: Replace `Page.stats` with `Page.profile` (`tab.profile`, SF Symbol `person.fill`) and `profilePath: [Route]`. Add `Route.headToHead(opponentId: String?, opponentName: String?)` so both `Profile` (`profilePath`) and `Players` (`playersPath`) push `StatsView` onto their own `NavigationStack`. Remove the top-left `person.crop.circle` `menu` toolbar item from all three tabs, add the `Edit` toolbar action on `Profile`, and keep `Courtside Lock` suppressing tab/navigation bars and back swipe.
  - Add `Profile/ProfileView.swift` and `Profile/ProfileStatsStore.swift` plus `APIClient` decoding for `/api/stats/summary`. Render identity card, `"Table tennis statistics"` card (3-column Wins/Losses/Win rate, Current streak, 5-badge Recent form, and Head-to-head link), `"Friends"` preview card (`See all (N)`, up to 2 accepted friends, stacked-avatar `+N other friends` row), `"Settings"` card (`Language` menu + `Live Activities` picker), `"Account"` card (`Privacy policy`, `Delete account`), and a destructive `Sign out` button with confirmation dialog.
  - Move display-name editing, `PhotosPicker`, `AvatarCrop`, and remove-photo confirmation out of `PlayersView.swift` into an `EditProfileSheet` presented from `ProfileView`.
  - Update `PlayersView.swift` to remove the `Your profile` section and make accepted friend rows push `Route.headToHead(opponentId:displayName:)`.
  - Update `StatsView.swift` to accept an optional pre-selected opponent (`id`, `displayName`) and render an empty state when that opponent has no finished games with the viewer.

**Alternatives considered:**
- _Keeping a hidden 4th tab or modal sheet for Head-to-Head Stats on iOS/Android_: Rejected because pushing onto the active `NavigationStack` (iOS) / `Page.Stats` with `statsReturnPage` (Android) gives native back-stack transitions and preserves exact return context from scoreboards opened via Head-to-Head Stats.

### 3. Friends Preview Ordering & Empty / Overflow States

**Decision:** Derive the Profile Friends preview from the existing `friendships` data (`status == "friends"`), sorted alphabetically (matching existing `Players` ordering):
- `0` accepted friends: Show `Friends`, empty-state message, and a CTA button/link navigating to `Players`.
- `1–2` accepted friends: Show `Friends`, `See all (N)` linking to `Players`, and each accepted friend row (`Avatar`, display name, `"Friends"` label) tapping through to Head-to-Head Stats for that friend.
- `3+` accepted friends: Show `Friends`, `See all (N)`, first 2 accepted friends, and a summary row with up to 3 overlapping mini-avatars (using the remaining friends starting from the 3rd friend) plus `+<N-2> other friends`, tapping through to `Players`.
- Pending incoming/outgoing requests are excluded from the Profile preview and remain in `Players`.

### 4. Cache Invalidation & Cross-Screen Freshness

**Decision:**
- On web, key personal stats with `["stats", "summary", viewerId]` (TanStack Query) and invalidate/refetch whenever Profile mounts or a game finishes/changes via existing query invalidations.
- On Android and iPhone, load personal stats on Profile appearance, pull-to-refresh, and foreground resume (alongside `directory.load()`), scoping in-memory state to the current `viewerId` so signing out or switching accounts never flashes another player's stats.

### 5. Watch Targets & Public Showcase

- **Watch targets (`apps/android/wear`, `apps/apple/Watch`):** No code or protocol changes; paired phone-to-watch competition/scoreboard flows are unaffected.
- **Localization:** Add new keys across all supported locales in `apps/web/src/shared/i18n/messages/`, `apps/android/mobile/src/main/res/values*/strings.xml`, and `apps/apple/iPhone/Localizable.xcstrings`.
- **Public showcase (`apps/web/about.html`):** Review copy and recapture affected web/phone screenshots showing the updated navigation bar and Profile screen after implementation.

## Risks / Trade-offs

- **Pre-selected friend with zero finished games in Head-to-Head Stats** → Previously, `Stats` only let users pick from `GET /api/stats/opponents` (players with ≥1 finished game). Clients must handle an opponent ID not present in the `opponents` list without throwing an error or overwriting the selection; render a dedicated empty state with a prompt to pick another opponent or return.
- **Large match histories in `playerSummary` query** → Reading `winner_id` for all finished games of one player from `available_competition_games` is lightweight for typical volumes, but an aggregate CTE (`count(*) FILTER (...)`) plus a `LIMIT` scan (or single ordered query) should be verified against existing indexes (`idx_competition_games_*`) and covered by backend integration tests with mixed registered/guest/abandoned/deleted games.
- **Overlap with in-progress `restrict-player-discovery-and-profile-data` and `localize-uchiva` changes** → Keep `Players` search and private-avatar authorization intact when removing only the self-profile editor from `Players`, and ensure all new UI copy uses existing i18n abstractions.

## Migration Plan

- **Database:** No schema migration required (`available_competition_games` and its underlying columns/indexes already exist).
- **Rollout order:** Deploy backend (`GET /api/stats/summary`) together with web in the container image first (backward-compatible additive route; existing `GET /api/stats/*` routes remain unchanged for older Android/iPhone builds), then roll out updated Android and iPhone builds.
- **Rollback:** Reverting the container or client releases is safe because no destructive schema or API changes are introduced.
