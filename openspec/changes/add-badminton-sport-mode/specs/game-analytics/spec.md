# game-analytics Delta Specification

## ADDED Requirements

### Requirement: Separate Stats by sport and Singles vs. Doubles format

Web, Android phone, and iPhone Stats SHALL scope analytics by **Sport** (`Table Tennis` or `Badminton`, defaulting omitted parameters to `table-tennis`). For sports supporting doubles (`Badminton`), Stats SHALL offer **Singles (`1v1`)** vs. **Doubles (`2v2`)**, where Doubles lets the viewer toggle **With partner** (same side) or **Against opponent** (opposite sides) across finished matches.

#### Scenario: Filter Stats to Badminton Doubles with a partner

- **WHEN** a registered player selects **Badminton → Doubles → With partner** and chooses Alex
- **THEN** Stats includes only finished Badminton `2v2` matches where the viewer and Alex were teammates, excluding Table Tennis matches, Badminton `1v1` matches, and matches where they played on opposite sides

#### Scenario: Legacy Stats client omits sport and format

- **WHEN** an older client calls the existing head-to-head Stats endpoint without `sport` or `format` query parameters
- **THEN** the backend defaults to `sport = "table-tennis"` and `format = "singles"` and returns the existing response contract

## MODIFIED Requirements

### Requirement: Show rally progression

Each finished match's progression SHALL expose ordered rally scores, score difference, original point times, largest leads, lead changes, and the first rally after which the winner stayed ahead. For multi-game matches (Badminton Best of 3), web, Android phone, and iPhone Stats SHALL provide a **clickable Broadcast Scoreboard Ledger** (aligned set columns without `G1`/`G2` pills) to inspect each game's progression chart separately.

#### Scenario: Correct a saved game

- **WHEN** an award is undone or redone
- **THEN** progression omits an undone award and includes a redone award at its original time
- **AND** the aggregates use the resulting effective rally sequence

#### Scenario: Inspect individual games of a finished Best-of-3 Badminton match

- **WHEN** a player opens a finished Best-of-3 Badminton match (`21–18, 17–21, 30–29`) in Stats and selects the third score column (`30` over `29`)
- **THEN** the progression chart displays Game 3's signed lead curve, midpoint 11 change-ends marker, and cap-winning rally (`30–29`)

### Requirement: Show decisive moments

Analytics SHALL count deuce/cap game wins and game-point / match-point opportunities, conversions, and saves using the match's `SportEngine` rules. In Badminton, a side has game or match point whenever winning the next rally finishes the game by a two-point margin OR by reaching the hard cap (`30` for target `21`; `21` for target `15`).

#### Scenario: Trade game points at deuce

- **WHEN** a player leads 11–10 in a Table Tennis game to 11 and their opponent wins the next rally
- **THEN** the leader gets one opportunity and the opponent gets one save

#### Scenario: Both sides hold match point at Badminton cap deuce

- **WHEN** Game 3 of a Badminton match to 21 reaches `29–29` and Side 1 wins `30–29`
- **THEN** Side 1 records a match-point opportunity and conversion, and Side 2 records a match-point opportunity
