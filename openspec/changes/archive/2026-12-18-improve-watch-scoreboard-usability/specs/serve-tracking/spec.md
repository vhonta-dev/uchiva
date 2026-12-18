## MODIFIED Requirements

### Requirement: Indicate the next server on live scoreboards

Web, Android phone, Wear OS and Apple Watch scoreboards SHALL mark the player serving the next rally when the live game's first server is known. The indication SHALL be accessible without relying on color alone. Both watches SHALL highlight the serving player's row using contrasting Uchiva colors and a visible serve label, with stable player name and score positions.

#### Scenario: Rotate service before deuce

- **WHEN** a live score advances from 0–0
- **THEN** the first server is shown at 0–0 and service alternates every two combined points for games to 11 and every five for games to 21

#### Scenario: Rotate service at deuce

- **WHEN** a live game continues from 10–10 at target 11 or 20–20 at target 21
- **THEN** service alternates on each subsequent counted point

#### Scenario: Correct or reconcile the score

- **WHEN** a point is undone, redone, confirmed, or rolled back
- **THEN** the indicator agrees with the resulting displayed score
- **AND** changing who scores the game never changes who serves at the same score

#### Scenario: The game has no next-server assignment

- **WHEN** the game is finished or abandoned, the competition has ended, or the client lacks a known first server for the selected game
- **THEN** the scoreboard shows no next-server indicator
