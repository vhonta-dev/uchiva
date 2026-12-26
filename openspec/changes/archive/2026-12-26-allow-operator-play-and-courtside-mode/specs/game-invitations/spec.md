# Spec Delta

## MODIFIED Requirements

### Requirement: Generate an invitation for each invited player

When a competition game is created through game setup or rematch, the system SHALL save one invitation per selected competitor who is a registered user (`role` is `player` or `operator`) other than the game creator, omitting `guest` competitors and the creator. Each invitation SHALL identify the saved competition and game and SHALL be visible and actionable only by its recipient.

#### Scenario: A creator starts a game for two other players

- **WHEN** a signed-in roster `operator` creates a game between two eligible registered competitors (`player` or `operator`, neither of whom is the creator)
- **THEN** each selected registered competitor receives one invitation for that game and the creator receives none

#### Scenario: A player starts a game against a roster operator

- **WHEN** a signed-in roster `player` creates a game against a roster `operator`
- **THEN** the `operator` receives one invitation for that game and the creator receives none

#### Scenario: A player or operator starts a game involving a guest

- **WHEN** a registered competitor or `operator` starts a game involving one or two `guest` competitors
- **THEN** only registered playing competitors other than the creator receive an invitation, and no invitation is created for any `guest`

#### Scenario: Game creation fails

- **WHEN** a game creation request fails without saving a game
- **THEN** no invitation is saved for that request

#### Scenario: A different player tries to read or dismiss an invitation

- **WHEN** a player requests or attempts to dismiss another player's invitation
- **THEN** the system denies access without revealing or changing the invitation
