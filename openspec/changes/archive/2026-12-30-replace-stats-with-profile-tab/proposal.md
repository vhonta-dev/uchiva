# Proposal

## Why

Players currently have to visit `Players` to edit their own profile and open a separate top-level `Stats` tab that only shows head-to-head analytics against one chosen opponent. Replacing the top-level `Stats` tab with a dedicated `Profile` tab gives players a clear home for their identity, overall table tennis record, and friends preview while keeping deep head-to-head analytics one tap away.

## What Changes

- **Navigation across web, Android phone/tablet, and iPhone/iPad**: Replace the top-level `Stats` destination with `Profile` so main navigation exposes `Competitions`, `Players`, and `Profile`. Remove the top-bar account menu icon from signed-in tabbed screens across all three clients and consolidate app settings and account actions inside `Profile` (retaining sign-in/registration language and sign-out controls before a profile is active).
- **Dedicated `Profile` screen**:
  - Top-right `Edit` action and a tappable profile identity card (avatar, display name, localized `"Table tennis"` subtitle) that open the Edit Profile flow (display name and avatar upload/crop/remove). Move own-profile editing out of `Players` so `Players` focuses on friends, pending requests, and player search.
  - `"Table tennis statistics"` summary card showing overall `Wins`, `Losses`, `Win rate` (from 1+ finished games, `—` at 0), `Current streak` (both win and loss streaks, `—` at 0), and `Recent form` (up to the 5 latest finished games), without an Achievements block.
  - `"Friends"` preview section showing `See all (N)`, up to 2 accepted friends, and a `+<N> other friends` stacked-avatar summary row when more than 2 exist (or an empty-state CTA to `Players`). Pending friend requests remain in `Players`.
  - `"Settings"` and `"Account"` cards below `Friends`, plus a distinct destructive `Sign out` button with confirmation: `Settings` hosts Language, Live Activities (iPhone), Switch-hands alerts and owner Account administration (web); `Account` hosts Privacy policy and Delete account.
- **Head-to-Head analytics relocation**: Keep existing Head-to-Head Stats accessible from Profile's Statistics section and by tapping any friend in `Profile` or `Players` (pre-selecting that opponent, with a clear empty state when they have no finished games together). Preserve `/stats` on web as a routable destination (with optional opponent pre-selection).
- **Backend personal stats summary API**: Add an authenticated NestJS endpoint returning the signed-in player's overall statistics computed from all finished games they participated in across competitions (including games against competition guests; excluding in-progress, abandoned, and deleted games), available to every approved registered player.

## Capabilities

### New Capabilities

- `player-profile`: Dedicated Profile view across web, Android phone, and iPhone/iPad covering player identity and editing, overall personal table tennis statistics summary (excluding achievements), and accepted-friends preview.

### Modified Capabilities

- `app-navigation`: Replace the top-level `Stats` navigation destination with `Profile` across web, Android, and iPhone/iPad while preserving top-bar account actions, contextual back navigation, and Courtside Lock suppression.
- `game-analytics`: Move Head-to-Head analytics entry points from top-level navigation to Profile's Statistics section and friend-row taps (with opponent pre-selection) while preserving existing head-to-head metrics, pagination, and progression views.

## Impact

- **Backend (`apps/backend`)**: New personal stats summary query and controller route in the `stats` module querying `available_competition_games` (no PostgreSQL schema migration required; uses existing indexed columns). No architecture changes to sessions, storage, or entitlements.
- **Web (`apps/web`)**: New `/profile` page and route in Feature-Sliced Design layout, updated `navigation.tsx` (desktop sidebar, mobile menu, mobile tab bar), own-profile editing moved out of `PlayersPage`, friend-row links into `/stats?opponent=<id>`, updated localization catalogs, and public `/about` showcase review.
- **Android (`apps/android/mobile`)**: Replace `Stats` bottom navigation / rail item with `Profile`, add `ProfileScreen` and state, move `ProfileEditor` / avatar picker out of `Directory`, push `StatsScreen` from Profile or friend taps with proper `BackHandler` and top app bar navigation, and localize new strings.
- **iPhone / iPad (`apps/apple/iPhone`)**: Replace `Stats` tab in `Dashboard` with `Profile`, add `ProfileView` and summary model/API client method, move own-profile editing out of `PlayersView`, push `StatsView` from Profile or friend taps, and update `Localizable.xcstrings`.
- **Watches (`apps/android/wear`, `apps/apple/Watch`)**: No functional or Watch Connectivity / Data Layer protocol changes; watch flows remain paired with phone competitions and scoreboards.
