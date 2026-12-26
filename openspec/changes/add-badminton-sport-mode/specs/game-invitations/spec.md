# game-invitations Delta Specification

## MODIFIED Requirements

### Requirement: Generate an invitation for each invited player

When a competition match is created through game setup or rematch, the system SHALL save one invitation per participating player other than the creator (`1` in `1v1`; `3` in `2v2`). Each invitation SHALL identify the saved competition and match and SHALL be visible and actionable only by its recipient.

#### Scenario: A creator starts a game for two other players

- **WHEN** a signed-in player creates a game involving other eligible players
- **THEN** each other participating player receives one invitation for that game and the creator receives none

#### Scenario: Game creation fails

- **WHEN** a game creation request fails without saving a game
- **THEN** no invitation is saved for that request

#### Scenario: A different player tries to read or dismiss an invitation

- **WHEN** a player requests or attempts to dismiss another player's invitation
- **THEN** the system denies access without revealing or changing the invitation

#### Scenario: Creator starts a 2v2 Badminton doubles match

- **WHEN** Maya creates a `2v2` Badminton match with partner Alex against Sam and Liam
- **THEN** Alex, Sam, and Liam each receive one pending invitation for that match and Maya receives none

#### Scenario: One doubles partner opens the invitation

- **WHEN** Alex opens or dismisses their invitation for the `2v2` match
- **THEN** Alex's pending invitation clears across Alex's clients without clearing Sam's or Liam's pending invitations
