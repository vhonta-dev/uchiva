# game-analytics Specification

## Purpose

Give players a private head-to-head view of their results against one opponent and show how the score progressed in each finished game.

## Requirements

### Requirement: Scope analytics to a player pair

The system SHALL require a registered viewer and use only finished games between that viewer and the selected opponent for pair analytics. Stats pickers SHALL list registered opponents with at least one finished game against the viewer and omit competition guests. Finished guest scoreboards retain their rally history and progression. Pair analytics SHALL also return the count of in-progress and abandoned games for the exact pair.

#### Scenario: Viewer has finished games against a registered player and a guest

- **WHEN** a registered player finishes games against both another registered player and a competition `guest` and opens Stats
- **THEN** only the registered opponent appears in the Stats opponent picker
- **AND** opening the finished guest game from its competition still displays its full rally history and score progression chart

#### Scenario: Reverse the player order

- **WHEN** a registered pair played in both saved player orders and also played other opponents
- **THEN** both orders are included and other pairings are excluded

#### Scenario: No shared games

- **WHEN** a registered viewer requests an opponent with no shared games
- **THEN** the system returns empty analytics without exposing that player's profile

### Requirement: Show head-to-head results

The web app SHALL show each player's wins and point share, current and longest win streaks, the ten latest outcomes newest first, and ISO-week and calendar-month totals for games, wins and points.

#### Scenario: Review recent form

- **WHEN** more than ten games are available
- **THEN** the form shows the ten newest outcomes

### Requirement: Show rally progression

Each finished game's progression SHALL expose its ordered rally scores, score difference and original point times, the largest lead for each player, lead changes, and the first rally after which the winner stayed strictly ahead. The finished web scoreboard SHALL offer a score progression chart alongside rally history.

#### Scenario: Correct a saved game

- **WHEN** an award is undone or redone
- **THEN** progression omits an undone award and includes a redone award at its original time
- **AND** the aggregates use the resulting effective rally sequence

### Requirement: Paginate the head-to-head game list

The Stats game list SHALL show at most ten finished games per page, ordered by creation time newest first with game ID descending to break ties. The web app SHALL open on the first page for each selected opponent and allow navigation to older pages and back when available. Pair aggregates and references to game records SHALL cover the full finished history on every page.

#### Scenario: Browse older finished games

- **WHEN** a pair has more than ten finished games
- **THEN** the first page shows the ten newest games
- **AND** the player can go to the next page, open an older game's progression, and return to the newest games
- **AND** the pair's totals and overall run and comeback references are available throughout

### Requirement: Show runs and comebacks

Analytics SHALL show each player's longest run of consecutive rally wins within each game and overall, with a game reference for the overall run. It SHALL show each winner's maximum deficit, count wins from a deficit of four or more as comebacks, and identify the biggest qualifying comeback and its game for each player.

#### Scenario: Recover from four points down

- **WHEN** a player wins after trailing by four points
- **THEN** the game counts as a comeback and is eligible for the biggest comeback

### Requirement: Show decisive moments

Analytics SHALL count deuce wins after a tie at one point below the game target, and count game-point opportunities, conversions, and saves. A player has game point before a rally when their score is at least one below the target and they lead by at least one. Winning that rally converts the opportunity and losing it gives the other player a save.

#### Scenario: Trade game points at deuce

- **WHEN** a player leads 11–10 in a game to 11 and their opponent wins the next rally
- **THEN** the leader gets one opportunity and the opponent gets one save

### Requirement: Report tempo and fatigue

Tempo SHALL report game duration from first to last effective point and the median and mean of positive adjacent point intervals no greater than three minutes. Fatigue SHALL group games into sessions when each starts within three hours of the previous game's last point and report games, viewer wins, viewer point share and median interval for positions one, two, three and four or later.

#### Scenario: Separate breaks and sessions

- **WHEN** adjacent points are more than three minutes apart
- **THEN** the interval is excluded from tempo but remains within elapsed duration
- **AND WHEN** the next game's first point is more than three hours after the prior game's last point
- **THEN** it starts a new session

### Requirement: Report calendar patterns and handle sparse rates

Calendar SHALL report games and viewer win share by weekday and hour of game creation. Calendar and trend groups SHALL use the client's validated IANA time zone with UTC fallback.

#### Scenario: Show sparse analytics

- **WHEN** fewer than five games support a rate
- **THEN** the web app shows “Not enough games yet” for the rate
- **AND** calendar buckets are shown only when they have at least three games, using that minimum for their win shares

### Requirement: Support desktop and phone browsers

The web app SHALL keep `/stats` routable (including optional opponent pre-selection) and open Head-to-Head Stats from Profile's Statistics section and by selecting an accepted friend in Profile or Players, instead of a top-level Stats navigation tab. Charts SHALL provide accessible textual alternatives along with loading, retryable error, and empty states.

#### Scenario: Pick an opponent from mobile navigation

- **WHEN** a registered player opens Profile at phone width, activates the Head-to-Head Stats action in the Statistics section, and chooses an eligible opponent
- **THEN** the app opens `/stats` where the player can read the pair's analytics and open a finished game's progression

#### Scenario: Select a friend to inspect head-to-head analytics

- **WHEN** a registered player selects an accepted friend in Profile or Players on web
- **THEN** the app opens Head-to-Head Stats pre-selected to that friend
- **AND** if the pair has no finished games yet, the page displays an empty state for that opponent rather than an error

### Requirement: Review head-to-head stats on Android phone

The Android phone app SHALL open Head-to-Head Stats from Profile's Statistics section and by tapping an accepted friend in Profile or Players, letting a registered player select or pre-select an opponent with finished games. It SHALL show each player's wins, points and point share, current and longest win streaks, and up to ten latest outcomes using the same sparse-rate thresholds as web Stats.

#### Scenario: Compare a played opponent

- **WHEN** a player opens Head-to-Head Stats from Profile or taps an accepted friend with finished games
- **THEN** the phone shows their head-to-head record and recent outcomes newest first, with active and abandoned games excluded from the record

#### Scenario: Tap a friend with no finished games together

- **WHEN** a player taps an accepted friend with whom they have zero finished games
- **THEN** Head-to-Head Stats opens for that friend and shows an empty state explaining no finished games exist yet

#### Scenario: Handle sparse or unavailable data

- **WHEN** the player has no eligible opponents, fewer than five finished games for a rate, or an unsuccessful read
- **THEN** the phone shows the applicable empty message, sparse-rate message, or retry action
- **AND** loading and retry never present another opponent's or another account's data as current

### Requirement: Browse finished games in Android Stats

Android Stats SHALL show at most ten finished games per page with newest first ordering and navigation to older pages and back when available. It SHALL open a game's rally progression and offer a link to its saved scoreboard. A chart SHALL have an accessible textual or tabular equivalent.

#### Scenario: Review an older game

- **WHEN** a player goes to an older page and selects a finished game
- **THEN** the phone shows the result, ordered rally scores and original times, lead changes, largest leads, and the rally from which the winner stayed ahead when available
- **AND** the player can open the same saved scoreboard or return to the same Stats opponent and game page

#### Scenario: Switch opponents

- **WHEN** the player chooses a different opponent
- **THEN** Stats opens on the first page for the new pair and keeps the new pair's record consistent when browsing older pages

### Requirement: Review head-to-head stats on iPhone

The iPhone app SHALL open Head-to-Head Stats from Profile's Statistics section and by tapping an accepted friend in Profile or Players, letting a registered player select or pre-select an opponent. It SHALL show each player's wins, points, point share, current and longest win streaks, and up to ten latest outcomes using the existing sparse-rate rules.

#### Scenario: Choose an opponent

- **WHEN** a player opens Head-to-Head Stats from Profile or taps an accepted friend with finished games
- **THEN** the app shows that pair's saved record and recent outcomes newest first, excluding active and abandoned games

#### Scenario: Tap a friend with no finished games together

- **WHEN** a player taps an accepted friend with whom they have zero finished games
- **THEN** Head-to-Head Stats opens for that friend and displays an empty state rather than an error

#### Scenario: Stats are sparse or unavailable

- **WHEN** there are no eligible opponents, fewer than five finished games for a rate, or an unsuccessful read
- **THEN** the app shows the applicable empty message, sparse-rate message, or retry action
- **AND** a loading or retry state does not present another opponent's or another account's data as current

### Requirement: Browse finished games in iPhone Stats

The iPhone app SHALL show up to ten finished games per page for the selected pair, newest first. It SHALL let a player open an individual game's rally progression and saved scoreboard. A chart SHALL have an accessible textual or tabular equivalent.

#### Scenario: Review an older game

- **WHEN** the player opens a finished game on an older page
- **THEN** the app shows the result, ordered rally scores and original times, lead changes, largest leads, and the rally from which the winner stayed ahead when available
- **AND** the player can open the same saved scoreboard or return to the same Stats opponent and game page

#### Scenario: Switch opponents

- **WHEN** the player selects a different opponent
- **THEN** Stats opens at the first page for the new pair and shows only that pair's record and games

### Requirement: Serve head-to-head analytics from synchronized per-game summaries

The backend SHALL maintain per-game summary metrics synchronized with game completion and undo/redo corrections so head-to-head analytics aggregate compact game summaries instead of replaying all historical rally commands across every match on every request.

#### Scenario: A finished game is recorded or corrected

- **WHEN** a game finishes, is corrected via undo/redo, or is reopened by undoing its winning point
- **THEN** the backend updates or removes that game's summary metrics atomically with the game state so head-to-head analytics reflect exact saved scores, durations, streaks, and clutch metrics without stale values
