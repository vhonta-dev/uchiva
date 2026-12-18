# serve-tracking Specification

## Purpose

Choose and preserve who serves first in every new competition game, then show who serves next as the saved or displayed score changes.

## Requirements

### Requirement: Choose a competition first-serve strategy

The web and Android phone competition creation forms SHALL offer **First serve** for free-form competitions. The choices SHALL be **Alternate**, **Previous winner**, and **Random each game**, with **Alternate** selected by default. The system SHALL save the choice with the competition and use it for all its new games and rematches.

#### Scenario: An organizer accepts the default

- **WHEN** an organizer creates a free-form competition without changing First serve, including from an older client
- **THEN** the competition uses Alternate

#### Scenario: An organizer selects a strategy

- **WHEN** an organizer selects Previous winner or Random each game before creating a competition
- **THEN** the saved competition reports that strategy and applies it to new games regardless of the starting client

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
