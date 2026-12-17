# Spec Delta

## ADDED Requirements

### Requirement: Review head-to-head stats on iPhone

The iPhone app SHALL let a registered player choose an opponent with at least one finished game against them. It SHALL show each player's wins, points, point share, current and longest win streaks, and up to ten latest outcomes using the existing sparse-rate rules.

#### Scenario: Choose an opponent

- **WHEN** a player opens Stats and chooses an eligible opponent
- **THEN** the app shows that pair's saved record and recent outcomes newest first, excluding active and abandoned games

#### Scenario: Stats are sparse or unavailable

- **WHEN** there are no eligible opponents, fewer than five finished games for a rate, or an unsuccessful read
- **THEN** the app shows the applicable empty message, sparse-rate message, or retry action
- **AND** a loading or retry state does not present another opponent's or another account's data as current

### Requirement: Browse finished games in iPhone Stats

The iPhone app SHALL show up to ten finished games per page for the selected pair, newest first. It SHALL let a player open an individual game's rally progression and saved scoreboard. A chart SHALL have an accessible textual or tabular equivalent.

#### Scenario: Review an older game

- **WHEN** the player opens a finished game on an older page
- **THEN** the app shows the result, ordered rally scores and original times, lead changes, largest leads, and the rally from which the winner stayed ahead when available
- **AND** the player can open the same saved scoreboard or return to the same Stats opponent and game page

#### Scenario: Switch opponents

- **WHEN** the player selects a different opponent
- **THEN** Stats opens at the first page for the new pair and shows only that pair's record and games
