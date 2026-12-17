# Proposal

## Why

Android players need a native way to compare their past results with an opponent and review how an individual game unfolded. The backend already provides the same private head-to-head data to the web dashboard.

## What Changes

- Add **Stats** to the Android phone navigation.
- Let a player choose an eligible opponent and review wins, point share, win streaks, and recent form.
- List finished games in pages and open an individual game's rally progression and saved scoreboard from Stats.

## Capabilities

### New Capabilities

### Modified Capabilities

- `app-navigation` adds a Stats destination on Android phones.
- `game-analytics` extends the existing head-to-head experience to the Android phone.

## Impact

Android phone navigation, Compose screens, and authenticated data access change. The phone reuses the NestJS stats endpoints and saved-game replay. The web dashboard remains the existing stats client, and the public showcase documents Android availability. This requires no watch release, new API route, or database migration.
