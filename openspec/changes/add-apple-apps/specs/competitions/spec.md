# Spec Delta

## ADDED Requirements

### Requirement: Set up and browse competitions on iPhone

The iPhone app SHALL let registered players browse competitions and create free-form competitions with a name, roster, and first-serve strategy. Competition detail SHALL show saved games, their status, and roster wins. Game setup SHALL use the competition roster and the same eligible players and scoring targets as Android.

#### Scenario: Set up a game

- **WHEN** a player creates a competition and starts an eligible game on iPhone
- **THEN** the app opens the saved game's scoreboard and the same competition and game are visible to eligible viewers on other clients
- **AND** a two-player roster preselects the pair, while a larger roster lets the player choose an eligible pair

#### Scenario: Choose first serve

- **WHEN** the creator selects Alternate, Previous winner, or Random each game
- **THEN** the saved competition uses that strategy for new games and rematches regardless of which client starts them
- **AND** Alternate is selected by default

### Requirement: Operate the iPhone scoreboard

The iPhone app SHALL display the saved score, elapsed time, game status, and the next server when known for a live game. It SHALL provide scoring, undo, redo, takeover, abandonment, finish, rematch, and competition closure when each action is available to the viewer under the existing rules.

#### Scenario: Record and correct a point

- **WHEN** an authorized scorer records or corrects a point on iPhone
- **THEN** all clients show the same saved score and next server after reconciliation
- **AND** retrying an uncertain point or correction records that action at most once

#### Scenario: Observe a change on another client

- **WHEN** another device scores, takes over, finishes, or closes a game the iPhone is viewing
- **THEN** the iPhone reconciles the authorized score, result, and available actions during live viewing or on return after a missed update

#### Scenario: Follow a rematch while playing

- **WHEN** a new direct rematch is saved while a participant is viewing its source game live or through the current result flow
- **THEN** the participant's iPhone opens the saved successor with its current score
- **AND** spectators and players deliberately reviewing history keep the original scoreboard selected
