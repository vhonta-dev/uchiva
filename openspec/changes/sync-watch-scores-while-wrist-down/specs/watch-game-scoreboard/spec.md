# Spec Delta

## MODIFIED Requirements

### Requirement: Recover the Apple Watch scoreboard after wrist-down

Apple Watch SHALL preserve the selected live scoreboard across wrist-down or temporary suspension. While dimmed (`isLuminanceReduced`) or inactive in Always On mode, the watch SHALL continue receiving and silently applying pushed snapshots from the paired iPhone without playing haptics or accepting scoring input. When active again, it SHALL immediately show the current score, reconcile missed updates, and avoid firing stale two-watch claims during initial wake reconciliation.

#### Scenario: Return between rallies

- **WHEN** the wearer raises their wrist or reopens the app after the display dimmed or slept
- **THEN** the watch restores the same game and accepts the first eligible gesture when interactive
- **AND** missed remote changes are reconciled on the next available connection

#### Scenario: Opponent scores while the wearer's wrist is lowered

- **WHEN** the wearer lowers their wrist on Apple Watch (Always On dimmed state) and the opponent saves a point while the paired iPhone receives live updates
- **THEN** the paired iPhone pushes the updated compact snapshot to the watch
- **AND** the watch updates its displayed dimmed score and confirmed history version silently without haptic feedback
- **AND** raising the wrist immediately shows the opponent's point so the wearer's next tap submits against the current revision

#### Scenario: Return after phone suspension or temporary disconnect

- **WHEN** the wearer raises their wrist after the iPhone was temporarily suspended or disconnected and missed remote updates
- **THEN** the watch shows a brief syncing indicator while reconciling the latest snapshot
- **AND** if a two-watch wearer taps during that brief wake reconciliation, the watch waits for the wake snapshot (up to a short bounded timeout): applying the tap immediately if the confirmed score is unchanged, or updating to the newer remote score without firing a doomed stale claim if the opponent already scored

#### Scenario: Dimmed face rejects accidental input

- **WHEN** the Apple Watch display is dimmed (`isLuminanceReduced`) during a live game and receives a pushed snapshot or touch
- **THEN** the watch ignores all scoring and undo gestures until active and un-dimmed

## ADDED Requirements

### Requirement: Sync Wear OS live scores during ambient and wrist-down states

While a live game is selected on Wear OS, the paired Android phone SHALL push authoritative compact snapshots over immediate and durable Wear OS Data Layer channels whenever the competition revision advances. Wear OS SHALL receive and silently apply pushed snapshots during ambient mode or while the live-game service keeps the session active, without playing haptics or accepting scoring input while ambient.

#### Scenario: Opponent scores while Wear OS is in ambient mode

- **WHEN** Wear OS enters ambient mode during a live game and the opponent saves a point
- **THEN** the paired Android phone fetches and pushes the updated compact snapshot over the Data Layer
- **AND** Wear OS applies the snapshot silently while ambient so the ambient score and history version reflect the saved point before the wearer wakes the screen

#### Scenario: Wearer wakes Wear OS after a missed update in two-watch mode

- **WHEN** Wear OS wakes from ambient mode after a temporary link pause and initiates wake reconciliation
- **THEN** Wear OS shows a brief syncing status while confirming the latest snapshot
- **AND** a two-watch tap during that brief wake reconciliation waits for the wake snapshot to settle before dispatching, avoiding a stale-revision rejection when the opponent already scored
