# sport-modes Specification

## Purpose

Define pluggable sport rule engines, unified multi-period and side-based match state projections, cross-platform rule parity, and sport iconography so Badminton ships now and Tennis and Padel can be added without schema or protocol rewrites.

## ADDED Requirements

### Requirement: Resolve sport rules through a pluggable sport registry

The system SHALL evaluate match scoring, period transitions, serve ownership, court-side indicators, point status, and in-match cues through a sport registry keyed by sport identifier (`table-tennis` and `badminton` initially, with extensible hooks for `tennis` and `padel`). Every sport SHALL project one unified `MatchState` across backend, Android, Wear OS, iPhone, and Apple Watch, verified by a shared golden fixture suite.

#### Scenario: Evaluate Table Tennis rules through the registry

- **WHEN** a `table-tennis` match to 11 or 21 advances rally by rally
- **THEN** the engine projects a single-period match with fixed 2-point or 5-point serve rotation (1-point rotation from deuce), win-by-2 with no cap, and `switch_hands` cues identical to legacy behavior

#### Scenario: Evaluate Badminton Best-of-3 rules through the registry

- **WHEN** a `badminton` Best-of-3 match to 21 (cap 30) advances rally by rally
- **THEN** the engine projects completed games, games won, current game points, rally-winner serve ownership, `R`/`L` court side, `game_point`/`match_point` status, and `change_ends` cues identically across backend, Android, Wear OS, iPhone, and Apple Watch

#### Scenario: Keep unimplemented sports hidden from app UI

- **WHEN** a registered player opens competition creation, competition filters, or Stats on web, Android phone, or iPhone
- **THEN** only implemented playable sports (`Table Tennis` and `Badminton`) appear in the UI, and no disabled "Coming soon" Tennis or Padel options are shown

### Requirement: Score Badminton games with BWF target and hard cap rules

Badminton matches SHALL support **Best of 1** and **Best of 3** formats with targets of **21 (cap 30, midpoint 11)** as default and **15 (cap 21, midpoint 8)** as the quick format. A game SHALL finish when a side reaches the target by two clear points OR reaches the hard cap. A Best-of-3 match SHALL finish when one side wins two games, transitioning automatically between games without requiring a manual start-next-game tap.

#### Scenario: Win a Badminton game by two points

- **WHEN** a Badminton game to 21 reaches 21–19 or 23–21
- **THEN** the leading side wins that game

#### Scenario: Win a Badminton game at the hard cap

- **WHEN** a Badminton game to 21 reaches 29–29 and either side wins the next rally (30–29), or a game to 15 reaches 20–20 and either side wins the next rally (21–20)
- **THEN** the side reaching the cap wins that game immediately despite a one-point margin

#### Scenario: Automatic transition between games in Best of 3

- **WHEN** a side wins Game 1 or Game 2 in a Best-of-3 Badminton match without yet winning the match
- **THEN** the match records the completed game score, increments that side's games-won tally, automatically starts the next game at `0–0` with the previous game's winner serving first from the Right court, and emits a non-blocking `change_ends` cue without requiring a separate start-next-game tap

### Requirement: Model matches as two sides supporting singles and doubles

Every match SHALL be represented by two sides (`side 0` and `side 1`), where each side contains one player (`1v1`) or two players (`2v2`) according to the sport's allowed team sizes. Table Tennis SHALL allow `1v1` (`teamSize = 1`). Badminton SHALL allow both `1v1` and `2v2` (`teamSize = 1 | 2`).

#### Scenario: Reject unsupported team size for a sport

- **WHEN** a client requests a `2v2` match in a `table-tennis` competition or supplies overlapping players across sides
- **THEN** the backend rejects the request without creating a match
