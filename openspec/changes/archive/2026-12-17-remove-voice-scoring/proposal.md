# Proposal

## Why

Uchiva is preparing for Google Play Internal Testing after PR #123. Manual scoring covers the release's scoring flows, so the app can stop collecting audio and retire the infrastructure that processes it.

## What Changes

- **BREAKING** Remove microphone capture and permissions, voice scoring and previews, spoken aliases, and app-generated speech on the web, Android phone, and Wear OS.
- **BREAKING** Remove the phone relay, voice Data Layer protocol, NestJS voice endpoints and parser, private speech gateway, and Workers AI binding. Drop voice-only persisted data from D1 with a forward migration.
- Keep manual scoring, pairing, rematches, and the visual, haptic, and platform accessibility feedback that supports them.
- Revise the showcase and recapture affected screenshots from the changed app with fictional players. Update the privacy policy draft, Data Safety worksheet, Play listing, and release checklist together with `add-account-deletion`.

## Capabilities

### New Capabilities

### Modified Capabilities

- `wear-voice-scoring` retires the voice scoring capability, including its web behavior.
- `wear-game-scoreboard` keeps touch scoring and switch-hands feedback with visual, haptic, and accessibility cues.
- `player-registration` retires spoken aliases and keeps display names as the player-facing identity.
- `competitions` requires manual scoring without microphone or speech processing and keeps saved live updates across clients.

## Impact

- Android phone and Wear OS lose voice code and protocol components while retaining the manual scoring and invitation interfaces. Web loses microphone capture, the preview and voice controls, and alias editing.
- NestJS and the Cloudflare Worker lose voice request handlers and speech integrations. The D1 migration removes `players.aliases` and preserves shared score history, including previously saved points and corrections.
- OpenSpec deltas in active changes that still require voice must be reconciled before they can reintroduce that behavior.
- Keep the Play listing title **Uchiva - Play. Score. Achieve.** and application ID `dev.vhonta.uchiva`. All verification for this follow-up uses local or isolated fixtures.
