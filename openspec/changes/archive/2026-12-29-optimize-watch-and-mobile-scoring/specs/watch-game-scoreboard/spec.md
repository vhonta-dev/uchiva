# Spec Delta

## ADDED Requirements

### Requirement: Minimize watch scoring round trips and idle polling

Both Wear OS and Apple Watch SHALL deliver queued point, correction, and mode mutations directly through their paired phone without blocking behind unrelated game-offer or full-snapshot reads, and their paired phones SHALL confirm each watch mutation in a single backend HTTP request via the compact scoreboard mutation view. Watches SHALL persist outbox state off the UI thread and SHALL avoid redundant polling or Bluetooth refresh storms during active live-hint delivery or on finished games.

#### Scenario: Scorer taps a point on Apple Watch during an active game

- **WHEN** the wearer records a point on Apple Watch while a game is selected
- **THEN** the watch persists the pending point off `@MainActor` and sends the command immediately to iPhone without waiting for an `.offers` or `.snapshot` round trip
- **AND** iPhone submits the mutation with `?view=scoreboard` and returns the confirmed snapshot in a single backend HTTP call

#### Scenario: Wear OS receives a live connection ready event

- **WHEN** the Android phone bridge establishes or renews a competition event stream for Wear OS and the competition revision has not changed
- **THEN** the phone bridge does not push a spurious `changed` Bluetooth wake-up to the watch
- **AND** Wear OS persists pending commands on a background I/O dispatcher and confirms points in a single backend HTTP round trip without firing periodic `/api/health` warm-up calls

#### Scenario: A watch displays a finished game

- **WHEN** a watch shows a confirmed finished game result
- **THEN** it stops rapid active-game polling and does not repeatedly fetch active game offers while staying on the result view
