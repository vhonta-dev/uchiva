## MODIFIED Requirements

### Requirement: Assign and save the first server

The system SHALL assign one of the two players as first server when it creates a game or rematch. It SHALL evaluate the chosen strategy using shared history of the same unordered pair in that competition. A saved game's first server SHALL remain stable across reads, retries of the same rematch, scoring takeover, and corrections.

#### Scenario: Alternate for a returning pair

- **WHEN** a game starts under Alternate
- **THEN** the system draws a random player if the pair has no previous game with a known first server in that competition
- **AND** otherwise the first server is the other player from the latest game with a known first server, even if the stored player order is reversed

#### Scenario: Give first serve to the previous winner

- **WHEN** a game starts under Previous winner
- **THEN** the system gives first serve to the winner of the pair's latest finished game in the competition, or draws a random player if there is no such winner
- **AND** games against other opponents and games with no winner do not determine the selection

#### Scenario: Draw again for every game

- **WHEN** a game or rematch starts under Random each game
- **THEN** either player has an equal chance to serve first, independent of previous assignments

#### Scenario: Two games are created close together

- **WHEN** the same pair creates two games concurrently under Alternate
- **THEN** only one new game is saved and its first server is assigned according to the saved competition strategy
- **AND** a later eligible game alternates from the latest saved assignment
