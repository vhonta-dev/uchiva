# Proposal

## Why

Uchiva gives one player responsibility for recording every rally. When both players have compatible watches, each can record their own points without looking for the other player's scoring control.

## What Changes

- Let the game organizer choose **One scorer** or **Each player scores their own points** during setup. Preselect two-watch scoring when both players' paired Uchiva watches are known to be ready, including a mixed Wear OS and Apple Watch pair. Keep the choice available when readiness is unknown.
- Let each watch score only for its wearer in two-watch mode. Offer **Tap** and **Swipe** as a preference stored on that watch, with Tap as the initial setting.
- Save the first valid claim for a rally, explain a rejected competing claim on the watch, and let the organizer correct the saved score. Keep one shared undo and redo history with separate permissions for a player's own points and the organizer's corrections.
- Let the organizer take over as the single scorer during a live game and explicitly re-enable two-watch scoring when ready. Keep saved points and surface points that failed to save for the players to review.

## Capabilities

### New Capabilities

### Modified Capabilities

- `competitions` defines scoring mode selection, readiness, scoring authorization, competing claims, organizer takeover, and shared correction rights.
- `watch-game-scoreboard` defines local gesture choice, point reconciliation, mode changes, and correction controls on Wear OS and Apple Watch.

## Impact

- Android and iPhone report paired-watch readiness and relay scoring actions. Web and both phone apps expose game setup and organizer controls and display the same saved score and available actions.
- Wear OS and Apple Watch expose the local gesture preference, point status, and eligible game actions through their existing phone pairings.
- NestJS and D1 persist scoring mode and enforce authorized writes, correction targets, and stale-action rejection. Readiness is shared through the authenticated API so an organizer can detect a mixed pair. Live score updates continue through the existing competition revision feed.
