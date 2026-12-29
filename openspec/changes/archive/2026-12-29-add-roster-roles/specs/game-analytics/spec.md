# Spec Delta

## MODIFIED Requirements

### Requirement: Scope analytics to a player pair

The system SHALL require a registered viewer and use only finished games between that viewer and a selected registered opponent, excluding competition-scoped `guest` competitors from Stats pickers while preserving per-game rally history and progression on finished scoreboards. Pair analytics SHALL return the count of in-progress and abandoned games for the exact pair.

#### Scenario: Viewer has finished games against a registered player and a guest

- **WHEN** a registered player finishes games against both another registered player and a competition `guest` and opens Stats
- **THEN** only the registered opponent appears in the Stats opponent picker
- **AND** opening the finished guest game from its competition still displays its full rally history and score progression chart

#### Scenario: Reverse the player order

- **WHEN** a registered pair played in both saved player orders and also played other opponents
- **THEN** both orders are included and other pairings are excluded

#### Scenario: No shared games

- **WHEN** a registered viewer requests an opponent with no shared games
- **THEN** the system returns empty analytics without exposing that player's profile
