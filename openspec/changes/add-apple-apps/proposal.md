# Proposal

## Why

iPhone players can use Uchiva in Safari, but they lack a native phone app and cannot score a rally from an Apple Watch. A native pair gives Apple players the same match-day experience as Android and Wear OS and lets everyone play in the same competitions.

## What Changes

- Add a native SwiftUI iPhone app with Android's navigation, sign-in and registration, player directory, profiles and avatars, friendships, account deletion entry, competitions, invitations, scoreboard, rally history, and head-to-head stats.
- Add a paired SwiftUI Apple Watch app with Wear OS's two-row live score, full-face tap and swipe scoring, hold-to-undo, serve indicator, switch-hands cues, and management actions including takeover, finish, and rematch.
- Keep watch scoring usable during a temporary disconnect. Confirm queued points through the paired iPhone and reconcile the same saved game across iPhone, Apple Watch, Android, Wear OS, and web.
- Match the Uchiva visual identity and screen hierarchy, adapting the watch face to the rectangular display and using Apple system controls, accessibility, and haptics.
- Update the public showcase and platform documentation when the Apple apps are available for the intended audience.

## Capabilities

### New Capabilities

### Modified Capabilities

- `app-navigation` adds native iPhone destinations and back navigation.
- `application-sessions` extends private sign-in, session recovery, sign-out, and the account deletion entry to the iPhone and its pairing.
- `player-registration` extends registration, profile editing, the player directory, and avatar management to iPhone.
- `player-friendships` brings existing friend requests, acceptance, and roster suggestions to iPhone.
- `competitions` extends competition setup, first serve, scoring, game management, and live reconciliation to iPhone.
- `game-invitations` extends invitation discovery, opening, dismissal, and paired handoff to iPhone and Apple Watch.
- `game-history` extends saved score and rally history review to iPhone.
- `game-analytics` extends Android's head-to-head stats and finished-game browsing to iPhone.
- `watch-game-scoreboard` adds Apple Watch discovery, scoring input, lifecycle, reconciliation, and rematch requirements.

## Impact

Add an Xcode project under `apps/apple` with iPhone and Apple Watch targets and a small shared Swift module. Reuse the Cloudflare Access application session flow, NestJS API, and competition revision feed. Add the iPhone callback to the staging Access application and verify it on a physical iPhone before configuring a release origin. The proposal requires no new API route or D1 migration.

Android and Wear OS provide the parity baseline and participate in cross-platform verification. The web dashboard participates in shared-game verification, and the public showcase gains Apple app copy and screenshots. The main OpenSpec requirements for Uchiva identity, account deletion, Android Stats, first serve, watch rematches, manual scoring, and Wear live scoring define the baseline for this change.
