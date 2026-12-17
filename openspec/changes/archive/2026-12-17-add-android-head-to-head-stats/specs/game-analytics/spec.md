# Spec Delta

## ADDED Requirements

### Requirement: Review head-to-head stats on Android phone

The Android phone app SHALL let a registered player select an opponent with at least one finished game against them. It SHALL show each player's wins, points and point share, current and longest win streaks, and up to ten latest outcomes. It SHALL use the saved pair results and the same sparse-rate thresholds as web Stats.

#### Scenario: Compare a played opponent

- **WHEN** a player opens Stats and chooses an eligible opponent
- **THEN** the phone shows their head-to-head record and recent outcomes newest first, with active and abandoned games excluded from the record

#### Scenario: Handle sparse or unavailable data

- **WHEN** the player has no eligible opponents, fewer than five finished games for a rate, or an unsuccessful read
- **THEN** the phone shows the applicable empty message, sparse-rate message, or retry action
- **AND** loading and retry never present another opponent's or another account's data as current

### Requirement: Browse finished games in Android Stats

Android Stats SHALL show at most ten finished games per page with newest first ordering and navigation to older pages and back when available. It SHALL open a game's rally progression and offer a link to its saved scoreboard. A chart SHALL have an accessible textual or tabular equivalent.

#### Scenario: Review an older game

- **WHEN** a player goes to an older page and selects a finished game
- **THEN** the phone shows the result, ordered rally scores and original times, lead changes, largest leads, and the rally from which the winner stayed ahead when available
- **AND** the player can open the same saved scoreboard or return to the same Stats opponent and game page

#### Scenario: Switch opponents

- **WHEN** the player chooses a different opponent
- **THEN** Stats opens on the first page for the new pair and keeps the new pair's record consistent when browsing older pages
