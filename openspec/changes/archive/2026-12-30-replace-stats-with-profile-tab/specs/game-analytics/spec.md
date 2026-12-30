# Spec Delta

## MODIFIED Requirements

### Requirement: Support desktop and phone browsers

The web app SHALL keep `/stats` routable (including optional opponent pre-selection) and open Head-to-Head Stats from Profile's Statistics section and by selecting an accepted friend in Profile or Players, instead of a top-level Stats navigation tab. Charts SHALL provide accessible textual alternatives along with loading, retryable error, and empty states.

#### Scenario: Pick an opponent from mobile navigation

- **WHEN** a registered player opens Profile at phone width, activates the Head-to-Head Stats action in the Statistics section, and chooses an eligible opponent
- **THEN** the app opens `/stats` where the player can read the pair's analytics and open a finished game's progression

#### Scenario: Select a friend to inspect head-to-head analytics

- **WHEN** a registered player selects an accepted friend in Profile or Players on web
- **THEN** the app opens Head-to-Head Stats pre-selected to that friend
- **AND** if the pair has no finished games yet, the page displays an empty state for that opponent rather than an error

### Requirement: Review head-to-head stats on Android phone

The Android phone app SHALL open Head-to-Head Stats from Profile's Statistics section and by tapping an accepted friend in Profile or Players, letting a registered player select or pre-select an opponent with finished games. It SHALL show each player's wins, points and point share, current and longest win streaks, and up to ten latest outcomes using the same sparse-rate thresholds as web Stats.

#### Scenario: Compare a played opponent

- **WHEN** a player opens Head-to-Head Stats from Profile or taps an accepted friend with finished games
- **THEN** the phone shows their head-to-head record and recent outcomes newest first, with active and abandoned games excluded from the record

#### Scenario: Tap a friend with no finished games together

- **WHEN** a player taps an accepted friend with whom they have zero finished games
- **THEN** Head-to-Head Stats opens for that friend and shows an empty state explaining no finished games exist yet

#### Scenario: Handle sparse or unavailable data

- **WHEN** the player has no eligible opponents, fewer than five finished games for a rate, or an unsuccessful read
- **THEN** the phone shows the applicable empty message, sparse-rate message, or retry action
- **AND** loading and retry never present another opponent's or another account's data as current

### Requirement: Review head-to-head stats on iPhone

The iPhone app SHALL open Head-to-Head Stats from Profile's Statistics section and by tapping an accepted friend in Profile or Players, letting a registered player select or pre-select an opponent. It SHALL show each player's wins, points, point share, current and longest win streaks, and up to ten latest outcomes using the existing sparse-rate rules.

#### Scenario: Choose an opponent

- **WHEN** a player opens Head-to-Head Stats from Profile or taps an accepted friend with finished games
- **THEN** the app shows that pair's saved record and recent outcomes newest first, excluding active and abandoned games

#### Scenario: Tap a friend with no finished games together

- **WHEN** a player taps an accepted friend with whom they have zero finished games
- **THEN** Head-to-Head Stats opens for that friend and displays an empty state rather than an error

#### Scenario: Stats are sparse or unavailable

- **WHEN** there are no eligible opponents, fewer than five finished games for a rate, or an unsuccessful read
- **THEN** the app shows the applicable empty message, sparse-rate message, or retry action
- **AND** a loading or retry state does not present another opponent's or another account's data as current
