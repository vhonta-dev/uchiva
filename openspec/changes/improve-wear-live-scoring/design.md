# Design

## Context

`WatchScoreboard` already installs the scoring pointer handler on its first page and routes a tap to the wearer by ID. The reported half-screen behavior requires reproduction on a watch. The filled backgrounds imply two hit targets even though the gesture route is shared. `PointQueue` currently uses a transient in-flight value to decide whether a point can be removed locally. That value clears on timeout while the server may already have saved the point.

## Goals / Non-Goals

**Goals**

- Match the approved stacked prototype and make every visible part of the live face participate in one gesture recognizer.
- Use the existing authenticated correction path for a saved point and preserve its exact target when delivery is uncertain.

**Non-Goals**

- Changing scoring roles, NFC or hardware inputs, live transport, or voice commands.

## Decisions

1. **Use one live face.** Render two centered horizontal rows stacked vertically with the organizer on top, player names aligned and large tabular scores. Use the existing Uchiva header color `#15243E` as one continuous interactive background. Place the passive page indicator above the scoring surface without creating a tap zone. Preserve high-contrast ambient rendering and the arms-down scoring behavior. The rematch change owns the final-score face and the serve-tracking change owns the rose marker beside a name.
2. **Classify one action per contact.** Attach the detector to the whole first page. Keep tap, right-to-left swipe, and hold mutually exclusive. Recognize a hold only on release after a deliberate stationary single-finger dwell. Keep the one-second accidental-point lockout during tap and swipe. An intentional correction can happen during that interval. Let vertical motion reach the pager and keep left-to-right swipe, palm contact, canceled sequences, ambient, and pager settling out of scoring. Tune the hold duration on a round physical watch. Give successful undo feedback a different haptic from point and switch-hands cues.
3. **Persist proof of attempted delivery.** Before transmitting a point, durably mark its queue entry as attempted. Treat restored entries without reliable delivery information conservatively. Only remove a proven never-sent point after persisting the new queue. For a confirmed point, use its existing correction target and history version. When the held point may have committed, preserve its original action ID and scope, reconcile it with the phone, and submit a correction only if that exact point is still the eligible latest target. Apply the same delivery checks to the management Undo. Keep point writes serialized while resolving that specific correction.
4. **Preserve lifecycle and protocol.** The watch owns local gesture intent and queued points. NestJS remains authoritative for saved history. Use the existing paired-phone Undo command and replay the same correction action ID if delivery is uncertain. Account, game, or scorer changes invalidate pending local correction intent. A rejected or superseded point never redirects Undo to another target.

## Risks / Trade-offs

- A drifting hold can become a swipe or page movement. Mutually exclusive classification, pager and ambient checks, and physical-device trials are needed to distinguish these inputs.
- After upgrading, old queue entries can have uncertain delivery. Reconcile them with their original action IDs before local cancellation or a correction.
