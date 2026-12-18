## ADDED Requirements

### Requirement: Limit players to one live game

The system SHALL allow a player to participate in at most one new in-progress game across all competitions. Starting a game, rematching or reopening a terminal game SHALL require both players to have no other in-progress game. Existing overlapping games SHALL remain accessible for resolution. The system SHALL distinguish a participation conflict from a closed competition.

#### Scenario: Concurrent games involve one player

- **WHEN** game creation or a reopening request races with another game involving either player
- **THEN** at most one new active game is saved and the rejected attempt creates no game, invitation or correction history

#### Scenario: A game ends

- **WHEN** a game finishes or is abandoned
- **THEN** its participants can start another game if they have no other active game

#### Scenario: A previously finished game is corrected

- **WHEN** undoing a terminal result would reopen a game while either player has another active game
- **THEN** the system rejects the correction and preserves the saved result

#### Scenario: Players already have overlapping live games

- **WHEN** players have multiple live games from before the restriction
- **THEN** the system exposes those games to their participants for resolution and prevents adding further overlapping games

## MODIFIED Requirements

### Requirement: Abandon a single game

Either game participant or the competition organizer SHALL be able to confirm abandonment of an in-progress game from web or phone. Both game participants SHALL also be able to confirm abandonment from their paired watches. The system SHALL preserve its score and history, record its end time, leave it without a winner, and leave the competition and other games running.

#### Scenario: Organizer abandons one of several live games

- **WHEN** the competition organizer confirms abandonment of one of several live games
- **THEN** the selected game ends with its saved score and other games remain playable

#### Scenario: A participant abandons their game

- **WHEN** either participant confirms abandonment of a live game in an open competition
- **THEN** that game shows Abandoned with its saved score and elapsed time and other games remain playable

#### Scenario: Abandonment conflicts with scoring

- **WHEN** a winning point and an abandonment request race
- **THEN** the first terminal transition wins and subsequent requests preserve that result and end time

#### Scenario: Unauthorized caller attempts abandonment

- **WHEN** a registered player who is neither a participant nor the competition organizer requests abandonment
- **THEN** the request is denied and the game remains unchanged
