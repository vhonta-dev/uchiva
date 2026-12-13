# Design

## Context

NestJS already emits the committed revision for a successful voice save. The Worker filters publishable paths, and its allowlist covers manual points and corrections but omits `/voice/save`. A focused Worker check returned HTTP 200 on both routes, with a revision published only for the manual point. The web's fallback poll runs every 27–33 seconds.

On Wear OS, opening a game and refreshing after a save normally require phone discovery, a Wear Data Layer round trip, and the phone's full competition read. The watch repeats the read roughly every four seconds and the phone renews its short-lived stream. The phone currently drops the confirmed state from the save response.

The reported game finished 11–6 with 17 committed points and no corrections. Worker voice preparation traffic occurred between commits, including during gaps of roughly 45 and 52 seconds. Those request URLs redact game IDs. The historical records establish that some clips reached the service in the match window, with capture loss, recognition outcomes, and the cause of the session interruptions still unverified.

## Goals / Non-Goals

**Goals**

- Keep microphone readiness and authorized scoring independently scoped to the current organizer, selected game, and paired phone.
- Apply all confirmed Wear snapshots through one revision-aware path and preserve the existing score/history write rules.
- Measure watch interaction and browser update latency at their separate network and display boundaries.

**Scope boundaries**

- Automatic capture is a Wear OS interaction. Web users continue to activate voice on a visible scoreboard.
- Capture is foreground and game-scoped. Between utterances, audio remains in a bounded in-memory buffer on the recording device and is discarded as capture advances.

## Decisions

### Publish the committed revision from voice saves

In `deploy/private-site.js`, register the exact authenticated voice save path alongside the existing mutations. Require a successful response with trusted NestJS metadata scoped to the requested competition. Continue stripping those headers and publishing best-effort through the existing Durable Object. Voice preparation and preview remain read-only. Verify a voice point and a voice undo through the existing stream so a future routing omission fails a test.

In `apps/web`, keep the current event-as-hint model. The hint wakes one viewer-scoped snapshot refresh, and only the authorized saved snapshot advances the score. Keep foreground recovery and fallback polling. Measure stream ready, commit-to-event, event-to-snapshot, and snapshot-to-render on a separate phone browser, with equivalent manual and voice writes. Keeping the current stream avoids increasing poll traffic or exposing score data in events.

### Return a compact authorized scoreboard

In `apps/backend`, add a selected-game scoreboard read under the existing authenticated competition and game path. Build a consistent projection of the two players, score, outcome, game history version, correction and dismissal eligibility, switch-hands flag, and competition revision. Resolve it through the current NestJS DAO and private Worker D1 gateway. Require the authenticated caller to belong to the exact game as a participant or its organizer. The read must preserve authorization and the existing rules for completed, rematched, dismissed, and ended games.

In Android `mobile`, reuse the projection for Wear reads and for the optional `snapshot` on a successful manual or voice reply. Echo the original action ID. Read the compact confirmed state after the commit while the phone handles the request, avoiding a second Wear message and a competition-wide read. Bound that optional read so a failed read leaves an accepted save accepted, with the old watch refresh available. Older app versions interoperate using the existing request and response fields. The phone may fall back to its existing competition read when it recognizes an older API without the new projection, while authorization failures remain terminal.

In Android `wear`, reuse the reachable phone for the selected game until capability loss or a request failure signals that discovery is needed. Use live hints to trigger immediate reads, coalesce refreshes, and retain foreground polling for recovery. Selection may replace an obsolete offer read. Apply push-triggered, polled, and command-returned snapshots through one routine that checks account, selected game, version, and dismissal. Measure opening and save acknowledgements separately before tuning the polling intervals.

### Manage Wear microphone readiness by game and account

Persist opt-in and mute for the signed-in account on that watch. Disclose cloud transcription before first use and request the runtime permission from the eligibility flow. Start capture only after an authorized selected-game snapshot, with an unlocked foreground watch and microphone permission. Preserve manual scoring and explicit preview. Preview temporarily owns the microphone and returns control to eligible live listening when it closes.

Model transient capture, phone, and recognition failures separately from a mute, denied permission, account change, or loss of eligibility. Use bounded retry or a connection or lifecycle signal to attempt recovery, revalidating the selected game first. Each restart creates a fresh session. Cancel unsent or prepared work from an old session, and check current scope before sending a save. Allow one utterance in flight, with clear waiting feedback.

Before handing off a save, retain the scoped utterance ID across a watch restart. If the save outcome is uncertain, the phone requests the authorized scoreboard projection with that ID. A lookup against committed game commands can confirm the save for the original organizer and game. A missing command row while a write may still be in flight is an unknown result. Keep the score check visible until a definitive outcome arrives or the organizer reviews a fresh scoreboard and explicitly resumes. Any retry retains the original ID and scope. Resuming capture discards the original clip.

### Render two independent Wear cues

Use the existing Wear `UchihaTheme` and generated Uchiha design tokens for the cue colors, typography, shapes, controls, and status treatments. Derive the glows from the existing semantic palette. If a shared token is needed, update `design/uchiha/tokens.json` and regenerate both platform outputs. Check the visuals on a round display against the themed scoreboard and actions page.

Use the existing saved-score switch-hands boundary decision for both speech and the three-second visual cue. Keep the visual cue independent of speech engine success and separate from the voice glow so a switch-hands reminder remains visible when recording, waiting, or muted. Keep score and controls legible, with a stable treatment and semantics when animations are disabled.

Render voice activity from a single state via the system's animation setting. Reuse local speech and capture suppression for “Try again” and switch-hands playback so the recognizer cannot hear the watch itself. A clip rejected before save can request a fresh command. An uncertain save receives “Check the score” feedback and follows reconciliation. Clear visual and audio cues on their deadlines or if the selected game loses scope.

### Correlate diagnostics across stages

Use the existing voice session and utterance IDs as opaque correlation IDs. Assign an utterance ID at detected speech so local discards also have a record. In Wear, the phone relay, and the server voice path, record narrowly scoped outcomes and elapsed durations for capture, delivery, matching, and save. Use local monotonic durations and IDs for joins across devices. Capture state transitions such as lock, permission loss, disconnect, resume, and uncertainty.

Use bounded platform diagnostics and the existing Worker observability deployment. A structured outcome allowlist excludes request bodies, audio, transcripts, spoken names, and credentials. Inspect redacted samples and reproduce one failure at each boundary with a test game. The existing game history records commits and is the reference when observability and the scoreboard disagree.

## Risks / Trade-offs

- **Accidental scoring or continuous battery use.** Scope capture to a consented, foreground organizer session and measure a sustained match on a physical watch with wrist lowering. Keep mute available and make the capture state visible.
- **Phone and watch run different builds.** Deploy the additive API and Worker fix first. Keep the old fields and read fallback during staggered Android installs.
- **Latency shifts into save acknowledgement.** Give the compact read a time budget and record both acknowledgement and render timings. Keep confirmed save feedback independent of snapshot availability.
- **Temporary SSE gaps.** Preserve reconnect and foreground reconciliation. A failed hint cannot fail a committed write.

## Migration Plan

Deploy the Worker routing fix and additive backend read before releasing the updated Android phone and Wear APKs. D1 already stores the score, competition revision, and action identity needed by this design. Roll back by restoring the earlier app builds or dropping the optional snapshot path. The earlier reads and clients remain compatible with the persisted game history.

## Open Questions

- Which capture or recognition failures account for the original match gaps? The historical logs cannot identify the outcome of every utterance. Use a staged replay with correlated outcomes to determine this.
- What are the paired devices' baseline timings for opening a game and applying a confirmed score, and the phone browser's commit-to-display timing? Record the baseline before tuning and compare the same manual and voice flows after the changes.
