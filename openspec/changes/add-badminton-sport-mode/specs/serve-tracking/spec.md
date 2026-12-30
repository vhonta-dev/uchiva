# serve-tracking Delta Specification

## MODIFIED Requirements

### Requirement: Assign and save the first server

The system SHALL assign one of the two sides (`side 0` or `side 1`, preserving `firstServerId` for `1v1`) as initial serving side when creating a match or rematch. It SHALL evaluate `firstServeStrategy` using shared history of the same unordered matchup in that competition (`1v1` pair or `2v2` team pairing ignoring order), falling back to random when no history exists, and keep the assignment stable across reads, retries, takeover, and corrections.

#### Scenario: Alternate for a returning pair

- **WHEN** a game starts under Alternate
- **THEN** the system draws a random player if the pair has no previous game with a known first server in that competition
- **AND** otherwise the first server is the other player from the latest game with a known first server, even if the stored player order is reversed

#### Scenario: Give first serve to the previous winner

- **WHEN** a game starts under Previous winner
- **THEN** the system gives first serve to the winner of the matchup's latest finished game in the competition, or draws randomly if there is no such winner
- **AND** games against other opponents and games with no winner do not determine the selection

#### Scenario: Draw again for every game

- **WHEN** a game or rematch starts under Random each game
- **THEN** either side has an equal chance to serve first, independent of previous assignments

#### Scenario: Two games are created close together

- **WHEN** the same pair creates two games concurrently under Alternate
- **THEN** only one new game is saved and its first server is assigned according to the saved competition strategy
- **AND** a later eligible game alternates from the latest saved assignment

#### Scenario: Alternate initial serve for a returning 2v2 team matchup

- **WHEN** `{Maya, Alex}` vs `{Sam, Liam}` starts a second Badminton doubles match under `alternate`
- **THEN** the initial serving side alternates from the team that served first in their latest prior match in that competition, regardless of side ordering

#### Scenario: New 2v2 team pairing in the same competition

- **WHEN** `{Maya, Sam}` vs `{Alex, Liam}` plays together for the first time in a competition under `alternate`
- **THEN** the system draws an initial serving side at random without being influenced by matches with different partner pairings

### Requirement: Indicate the next server on live scoreboards

Web, Android phone, iPhone, Wear OS, and Apple Watch scoreboards SHALL mark the serving side without relying on color alone. Table Tennis SHALL rotate service every 2/5 points (every point at deuce). Badminton (`1v1` and `2v2`) SHALL give service to the previous rally's winner (and the previous game's winner at `0–0` of Game 2/3) and display the **`R` (even) / `L` (odd)** service court badge.

#### Scenario: Rotate service before deuce

- **WHEN** a live Table Tennis score advances from 0–0
- **THEN** the first server is shown at 0–0 and service alternates every two combined points for games to 11 and every five for games to 21

#### Scenario: Rotate service at deuce

- **WHEN** a live Table Tennis game continues from 10–10 at target 11 or 20–20 at target 21
- **THEN** service alternates on each subsequent counted point

#### Scenario: Correct or reconcile the score

- **WHEN** a point is undone, redone, confirmed, or rolled back
- **THEN** the indicator agrees with the resulting displayed score
- **AND** changing who scores the game never changes who serves at the same score

#### Scenario: The game has no next-server assignment

- **WHEN** the game is finished or abandoned, the competition has ended, or the client lacks a known first server for the selected game
- **THEN** the scoreboard shows no next-server indicator

#### Scenario: Badminton rally-winner serve ownership and L/R court

- **WHEN** Side 1 serves at `0–0` (`R`), loses the rally (`0–1`), and Side 2 then wins the next rally (`0–2`)
- **THEN** at `0–1` Side 2 serves from the **Left (`L`)** court, and at `0–2` Side 2 serves from the **Right (`R`)** court

#### Scenario: Best-of-3 next-game first server

- **WHEN** Side 2 wins Game 1 (`18–21`) in a Best-of-3 Badminton match
- **THEN** Game 2 starts at `0–0` with Side 2 serving from the **Right (`R`)** court

#### Scenario: Undo restores exact Badminton server and court

- **WHEN** a rally that changed service or crossed a game boundary is undone
- **THEN** the serving side and `R`/`L` court indicator revert accurately to the prior rally state across all clients
