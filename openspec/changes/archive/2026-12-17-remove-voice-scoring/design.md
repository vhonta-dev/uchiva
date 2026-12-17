# Design

## Context

Wear OS sends voice clips through a phone listener. The web scoreboard captures directly. Both flows reach the same NestJS prepare and save controller. Recognition uses a private Worker speech gateway and Workers AI. Spoken aliases live in `players.aliases`, added by migration `0012`. Voice preparation is held in memory. Saved points and corrections use the ordinary competition history tables.

## Goals / Non-Goals

The release removes the complete audio path and preserves the existing manual scoring contracts. Verification targets current builds and a direct check of retired server routes. The scope includes release preparation and local verification.

## Decisions

1. **Remove the native voice protocol at both ends.** Delete the Wear capture, permission, voice state, relay client, and app speech output. Remove the phone relay service, manifest filter, and shared voice messages. Retain the scoreboard and invitation paths and the existing action IDs and retry behavior. Keep the visual switch-hands indicator, vibration, and Compose accessibility semantics so platform assistive technology can still announce relevant content.
2. **Remove web capture and profile aliases.** Delete the browser capture and worklet, voice API client, scoreboard preview and controls, and alias controls on web and phone. Keep existing manual point, correction, and profile-display-name requests. Update stats copy to describe the actual manual scoring and delivery timing.
3. **Remove voice handlers and infrastructure.** Delete prepare and save, the dedicated raw MIME parser, voice-specific authorization context and settings where unused, the Worker speech intercept, gateway, and AI binding. Remove voice from the live mutation matcher. Ensure retired API paths return a failure and publish no revision. Retain avatar and push gateways and the shared score and history routes. Feature flags or legacy compatibility stubs would leave unused audio paths to maintain.
4. **Drop the aliases column through a forward migration.** Remove alias fields from the API and NestJS query types and mappings. Keep historical migration `0012` so fresh and existing databases reach the same schema. The next available migration for this change drops `players.aliases`. Current queries still go through the private NestJS-to-Worker D1 intercept. There is no separate voice table to drop. The shared points, commands, and events tables contain valid saved results and remain in use.

## Risks / Trade-offs

- Voice and switch-hands visuals share a modifier. Preserve the edge treatment and reduced-motion behavior when simplifying it, and verify touch input and accessibility focus on Wear OS.
- Removing voice tests can obscure scoring regressions. Retain coverage for the shared manual behavior and replace the old voice flow coverage with rejection tests at the Worker and NestJS boundaries.
- The active `rebrand-uchiva` and `improve-wear-live-scoring` changes still reference voice. Reconcile their outstanding deltas and verification language wherever they would bring back retired behavior. Keep unrelated work and archived history intact.

## Migration Plan

- Develop from updated `main` and verify the D1 migration against fixtures that already have aliases, sessions, competitions, and event history, plus a clean database built from the full migration sequence.
- Verify the voice-free build works with and without the legacy column. For a future authorized rollout, put that build into service before dropping the column so no running build still selects or updates it. Apply the migration separately after confirming that the voice routes are gone. Use local migrations during this follow-up.
- After the column is dropped, rollback requires a build that works with the voice-free schema. A schema rollback alone cannot recover erased aliases. Handle historical copies and former provider processing in the retention documentation for `add-account-deletion`.
