# Proposal

## Why

Rally scoring on Wear OS should stay ready between points and make recording, failures, and switch-hands reminders visible at a glance. In a reported 11–6 game, voice requests reached the Worker during gaps in saved scores, and a reproduced routing bug shows why a successfully saved voice point can still appear late to another viewer.

## What Changes

- Add a three-second Wear scoreboard pulse to the existing switch-hands cue, including a steady highlight when animations are disabled.
- Replace the Wear voice ring with a steady listening glow, a brighter pulsing recording glow, and a dim steady waiting glow. Give recoverable failures a brief visual and spoken retry cue and distinguish an unconfirmed save.
- Match all Wear visuals to the Uchiha design system, including scoreboard cues, voice states, and consent and mute controls.
- Replace per-game Wear arming with one-time consent and automatic listening in eligible organizer views. Resume after recoverable interruptions once the same game is validated. Keep a mute control, signed-in game scope, and explicit voice activation on the web.
- Correlate voice capture, phone relay, recognition, and save outcomes without retaining audio or transcripts. Verify interrupted capture separately from successfully saved scores that appear late.
- Reduce the time to open a Wear game and display a confirmed manual or voice score by avoiding redundant phone discovery and full competition reads.
- Publish competition revisions for successful voice saves. Verify delivery through the existing server-sent events stream to another phone browser, including reconnect and foreground recovery.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `wear-game-scoreboard` covers the visual switch-hands cue and faster display of authorized, saved game state.
- `wear-voice-scoring` covers automatic Wear listening, recovery, accessible voice activity, and diagnostics with bounded data collection.
- `competitions` covers live delivery of saved voice scores and corrections to foreground observers.

## Impact

- Wear OS renders the cues and owns microphone consent, capture, and recovery. The Android phone app remains the authenticated paired relay and forwards scoped game snapshots and confirmed actions.
- The NestJS API provides a selected-game scoreboard read and saved score state. D1 remains authoritative. The Worker publishes the committed competition revision through the existing Durable Object relay.
- The responsive web scoreboard keeps its authenticated snapshot and server-sent events flow. Voice activation on the web stays explicit.
- The watch-to-phone protocol gains an optional confirmed snapshot for compatible versions. The existing snapshot refresh supports mixed versions. No D1 schema migration is expected.
