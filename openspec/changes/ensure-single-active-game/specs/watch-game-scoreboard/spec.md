## ADDED Requirements

### Requirement: Discover active games from the server

Both paired watch platforms SHALL discover the signed-in wearer's authorized live games via the paired phone and server. They SHALL prioritize an active game over remembered game references and historical invitations. A wearer with overlapping legacy games SHALL be offered each live game. Discovery SHALL work independently of invitation acknowledgement and game creation platform.

#### Scenario: A watch opens after a game was created elsewhere

- **WHEN** the paired phone is signed in and the wearer has an active game created from web or another client
- **THEN** the watch presents Resume game even if the invitation was dismissed or the paired phone remembers an abandoned game

#### Scenario: The selected game ends

- **WHEN** a selected game's saved result becomes terminal
- **THEN** the watch presents the result and an explicit path to current games
- **AND** opening game selection checks for active games without reoffering stale historical game references as active

#### Scenario: An existing account has multiple live games

- **WHEN** an account has overlapping saved live games
- **THEN** the watch offers the identifiable games so the wearer can choose one and resolve the others

#### Scenario: An earlier score change is pending

- **WHEN** the watch discovers a different active game while an action for a prior game is uncertain
- **THEN** pending actions retain their original game and account identities and are reconciled independently

## MODIFIED Requirements

### Requirement: Discover and view a paired game

Wear OS SHALL offer the signed-in wearer’s active games from the server. An authorized invitation SHALL continue to offer a handoff to phone while pending. A watch viewer SHALL see both names, scores and current result.

#### Scenario: Creator receives no invitation

- **WHEN** a phone creates a game or rematch
- **THEN** its paired watch offers Resume game for the saved IDs without requiring a self-invitation

#### Scenario: Opponent opens an invitation

- **WHEN** an invited player chooses Resume game on their paired watch
- **THEN** the watch opens that game and the existing Open on phone action remains available

#### Scenario: Reconnect or switch accounts

- **WHEN** a watch reconnects or its paired phone changes accounts
- **THEN** the watch obtains a fresh authorized snapshot before resuming interaction and clears another account’s game data

### Requirement: Discover an authorized game on Apple Watch

The Apple Watch app SHALL use the paired iPhone's registered player to offer that player’s server-confirmed active games, their eligible invitation handoff, and games with waiting score actions. The watch SHALL show how to connect or sign in when it lacks a ready phone session.

#### Scenario: The wearer started the game

- **WHEN** a signed-in iPhone player starts a game for themselves and opens the paired watch app
- **THEN** the watch offers the saved game without requiring an invitation for the creator

#### Scenario: Recover a selected game

- **WHEN** the watch reconnects or reopens with a saved game selection for the current player
- **THEN** it reloads that exact game and its current permissions or explains why it is unavailable
