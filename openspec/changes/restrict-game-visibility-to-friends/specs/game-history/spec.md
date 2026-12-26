# Spec Delta

## ADDED Requirements

### Requirement: Authorize rally history reads

Uchiva SHALL return a game's rally history only to viewers authorized to see that game under `competitions`. A direct history request for a hidden game SHALL return the same response as a request for a missing game.

#### Scenario: An unauthorized viewer requests a known game ID

- **WHEN** a signed-in viewer who cannot see a game requests its rally history by ID
- **THEN** the API reveals no rally, score, or result data and returns the missing-game response

#### Scenario: A player reviews a game against a non-friend

- **WHEN** a registered participant opens the rally history of their own game against a player they have not befriended
- **THEN** its full available rally history is returned

#### Scenario: The Uchiva owner reviews a result

- **WHEN** the approved Uchiva owner opens rally history for a game between two unrelated players
- **THEN** its full available rally history is returned
