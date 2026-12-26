# competitions Delta Specification

## ADDED Requirements

### Requirement: Select an immutable sport when creating a competition

Competition creation on web, Android phone, and iPhone SHALL offer a **Sport** selector (**Table Tennis** and **Badminton**) with each sport's Option D diagonal-axis icon. The backend SHALL store `sport` immutably on the competition, default omitted values and legacy competitions to `table-tennis`, and competition lists SHALL show sport badges and sport filtering.

#### Scenario: Create a Badminton competition

- **WHEN** a registered player selects **Badminton**, chooses at least two roster members, enters a name, and submits
- **THEN** the system saves the competition with `sport = "badminton"` and displays its Badminton icon and badge across web, Android phone, and iPhone

#### Scenario: Legacy client omits sport on creation

- **WHEN** an older client creates a competition without specifying `sport`
- **THEN** the backend saves the competition with `sport = "table-tennis"`

### Requirement: Display multi-game match scores with a Broadcast Scoreboard Ledger

For multi-game matches (Badminton Best of 3, and future Tennis/Padel sets), web, Android phone, and iPhone scoreboards and match rows SHALL display scores in an aligned two-row **Broadcast Scoreboard Ledger** (bolded winners, tinted live column, no boxy `G1`/`G2` pills). Single-game matches SHALL omit the multi-game ledger.

#### Scenario: View a live Best-of-3 Badminton match in Game 3

- **WHEN** a player opens a live Best-of-3 Badminton scoreboard after Game 1 (`21–18`) and Game 2 (`17–21`) with Game 3 at `12–9`
- **THEN** web, Android phone, and iPhone show the aligned two-row Broadcast Ledger (`21  17  [12]` over `18  21  [9]`) alongside the large current-game score cards and game-win dots, with no `G1`/`G2` pills

## MODIFIED Requirements

### Requirement: Add a game to an open competition

A roster member SHALL be able to start their own match in an open competition using rules valid for the competition's sport, becoming the organizer on Side 1. Table Tennis SHALL allow `1v1` to `11` or `21`. Badminton SHALL allow `1v1` or `2v2` (when roster >= 4, auto-filling Side 2 opponents on a 4-player roster), Best of 1 or Best of 3, and target `21 (cap 30)` or `15 (cap 21)`. Legacy `1v1` Table Tennis payloads SHALL remain supported.

#### Scenario: A roster member starts their own game

- **WHEN** a roster member selects themselves and an eligible opponent and a valid target in an open competition
- **THEN** the backend adds the game without changing other games in the competition

#### Scenario: A registered player creates a game for two others

- **WHEN** a signed-in player submits a game for two other roster members
- **THEN** the backend rejects the request and creates no game or invitation

#### Scenario: Game setup is invalid

- **WHEN** a caller is absent from the pairing or supplies a duplicate player, a player outside the roster, or an invalid target for the sport
- **THEN** the backend rejects the request without creating a game

#### Scenario: Creation succeeds from competition detail

- **WHEN** a player creates a game in either app
- **THEN** the app opens that game's scoreboard at 0–0

#### Scenario: Start a 2v2 Best-of-3 Badminton match with a four-player roster

- **WHEN** a roster member opens a 4-player Badminton competition, chooses **Doubles (2v2)**, picks their partner, leaves **Best of 3** and **21 (cap 30)** selected, and starts the match
- **THEN** the other two roster members are auto-assigned as opponents, the backend saves a 2v2 Best-of-3 Badminton match at `0–0`, and the client opens its scoreboard

#### Scenario: Mix 1v1 and 2v2 matches in the same Badminton competition

- **WHEN** a 4-player Badminton competition already contains a finished `1v1` match and a roster member starts a `2v2` match
- **THEN** the backend saves the `2v2` match in the same competition without affecting earlier matches

#### Scenario: Invalid team size or target for the competition sport

- **WHEN** a caller requests `target = 15` in a Table Tennis competition or `2v2` with duplicate players or fewer than four distinct roster members
- **THEN** the backend rejects the request without creating a match

### Requirement: Start a rematch

Only the game organizer SHALL be able to start a rematch from their finished match in an open competition when they are one of its participants. The backend SHALL create a new match at `0–0` preserving exact sides, sport rules (`teamSize`, `bestOf`, `target`, `cap`), and scoring mode. Clients SHALL offer Rematch only to the organizer on eligible scoreboards, and a source match SHALL have at most one direct successor.

#### Scenario: Start a rematch from a finished game

- **WHEN** the game organizer who played selects Rematch from a finished game in an open competition
- **THEN** the backend creates a new game with the original players and rules, records the same organizer for the rematch, preserves the finished result, and the client opens the new scoreboard at 0–0

#### Scenario: A different player views or requests a rematch

- **WHEN** another participant or a separate competition organizer views an eligible scoreboard or sends a rematch request directly
- **THEN** the app hides Rematch and the backend denies the request without creating a game

#### Scenario: The source game or competition is ineligible

- **WHEN** the organizer requests creation of a rematch for a game outside the competition, a game that has no winner, or a game in an ended competition
- **THEN** the backend rejects the request without creating a game

#### Scenario: Another device already started the rematch

- **WHEN** authorized requests for the same source reach the backend more than once, including concurrently
- **THEN** the backend saves one direct successor and reuses it for eligible requests, with one saved invitation and rematch history link per applicable recipient and source

#### Scenario: A stale request refers to a corrected result

- **WHEN** a client sends a request for a specific saved result that has since been corrected and no rematch was created for that request
- **THEN** the system rejects the stale request and refreshes the source before the organizer can choose again

#### Scenario: Start another game after a rematch

- **WHEN** the successor finishes and its eligible organizer rematches it
- **THEN** a new direct successor starts at 0–0 and all earlier results stay in the competition history

#### Scenario: Start a rematch from a finished 2v2 Best-of-3 Badminton match

- **WHEN** the organizer of a finished `2v2` Best-of-3 Badminton match selects Rematch
- **THEN** the backend creates a new `2v2` Best-of-3 match with the exact same two teams, point target, cap, and scoring mode, evaluates `firstServeStrategy` for that team matchup, and opens the new scoreboard at `0–0`

### Requirement: Record one point

In **One scorer** (`single`), only the current scorer SHALL award either side a point. In **Each player/side scores their own points** (`two-watch`), any participant SHALL claim a point only for their own side against `expectedSequence` so at most one claim succeeds per rally (preventing `2v2` teammate double-scoring). The backend SHALL save points atomically with projected `MatchState`, deduplicate retries, and retain legacy `1v1` Table Tennis fields.

#### Scenario: Organizer awards a point

- **WHEN** the organizer awards one point to a participating side in an in-progress one-scorer game
- **THEN** the backend increments only that side's score by one and returns the saved game state

#### Scenario: A player awards their own point

- **WHEN** a participant submits a valid claim for their own side in an in-progress two-watch game
- **THEN** the backend increments that side's score by one and returns the saved game state

#### Scenario: Scoring action is retried

- **WHEN** a successful scoring action is resubmitted by the same actor with the same action identifier and payload, including after the game has finished
- **THEN** the backend recognizes the existing action without awarding another point

#### Scenario: Scoring is rejected

- **WHEN** a caller lacks scoring permission in the current mode, the recipient is ineligible, or a new point is submitted for a terminal game
- **THEN** the backend rejects the request and preserves the score

#### Scenario: Two teammates tap simultaneously in 2v2 side self-scoring

- **WHEN** both partners on Side 1 submit distinct point claims for Side 1 against the same `expectedSequence`
- **THEN** the backend awards one point to Side 1 for the first saved claim and returns a conflict with the confirmed state for the second claim without double-scoring the rally

### Requirement: Select a game scoring mode

Game setup on web, Android phone, and iPhone SHALL let the organizer choose **One scorer** (`single`) or **Each player/side scores their own points** (`two-watch`). Setup SHALL preselect `two-watch` when both players in `1v1`—or at least one player on each side in `2v2`—have recent watch readiness.

#### Scenario: Both players have recent watch readiness

- **WHEN** game setup identifies two players whose signed-in phones have recently confirmed compatible paired watches
- **THEN** the app preselects **Each player scores their own points**, including for a mixed Wear OS and Apple Watch pair

#### Scenario: Readiness is missing or stale

- **WHEN** either side's watch readiness cannot be confirmed
- **THEN** the app defaults to **One scorer** and still allows the organizer to select either mode
- **AND** the app does not expose an opponent's device details or assume that a missing signal means the player has no watch

#### Scenario: Readiness changes after an explicit selection

- **WHEN** a readiness update arrives after the organizer selects a mode for the draft, or after the game is saved
- **THEN** the update does not replace the explicit choice or change the saved game's mode

#### Scenario: Create from an older client

- **WHEN** a client starts a game without specifying a scoring mode
- **THEN** the game starts with **One scorer**

#### Scenario: Start a quick rematch

- **WHEN** the organizer starts a rematch from a confirmed result
- **THEN** the new game starts with the mode last saved for the source game
- **AND** the successor has its own point claims and available corrections

#### Scenario: Readiness preselection in 2v2 Badminton

- **WHEN** at least one player on Side 1 and at least one player on Side 2 have confirmed recent watch readiness in `2v2` setup
- **THEN** the app preselects **Each side scores their own points** without exposing individual opponents' device details

### Requirement: Show competition wins on the roster

The web, Android phone, and iPhone competition detail SHALL show each roster member's total finished match wins in that competition, including zero. Each finished `1v1` match SHALL add one win to its winner, and each finished `2v2` match SHALL add one win to **both players on the winning side**. Active and abandoned matches SHALL contribute zero.

#### Scenario: View a roster with mixed game results

- **WHEN** a player opens a competition with a finished game, a finished rematch, an active game, and an abandoned game
- **THEN** each finished game contributes one win to its saved winner(s), active and abandoned games contribute zero, and players with no wins display zero
- **AND** the same totals appear when the competition is ended and reopened for viewing

#### Scenario: Undo or redo a winning point

- **WHEN** the organizer undoes a winning point and later redoes it
- **THEN** the roster removes and restores that game's win(s) as the updated saved results arrive

#### Scenario: View another competition

- **WHEN** a roster member also won games in a different competition
- **THEN** those games are excluded from the displayed total

#### Scenario: Finished 2v2 match increments wins for both partners

- **WHEN** Side 1 (`Maya & Alex`) wins a Best-of-3 Badminton doubles match `2–1`
- **THEN** both Maya and Alex increment their competition roster win count by one

### Requirement: Limit players to one live game

The system SHALL allow each player to participate in at most one new in-progress match across all competitions. Starting, rematching, or reopening a `1v1` or `2v2` match SHALL require **all participants** to have no other in-progress match, acquiring sorted per-player advisory locks before the competition lock.

#### Scenario: Concurrent games involve one player

- **WHEN** game creation or a reopening request races with another game involving any participant
- **THEN** at most one new active game is saved and the rejected attempt creates no game, invitation or correction history

#### Scenario: A game ends

- **WHEN** a game finishes or is abandoned
- **THEN** its participants can start another game if they have no other active game

#### Scenario: A previously finished game is corrected

- **WHEN** undoing a terminal result would reopen a game while any participant has another active game
- **THEN** the system rejects the correction and preserves the saved result

#### Scenario: Players already have overlapping live games

- **WHEN** players have multiple live games from before the restriction
- **THEN** the system exposes those games to their participants for resolution and prevents adding further overlapping games

#### Scenario: Fourth player is already in another live match

- **WHEN** a roster member tries to start a `2v2` Badminton match where one of the four players already has an in-progress match in any competition
- **THEN** the backend rejects creation with a participation conflict and creates no match or invitations

### Requirement: Abandon a single game

Any match participant (either player in `1v1`, any of the four players in `2v2`) or the competition organizer SHALL be able to confirm abandonment of an in-progress match from web or phone, and any participant SHALL be able to confirm abandonment from their paired watch. The system SHALL preserve its score and history, record its end time, leave it without a winner, and leave other games running.

#### Scenario: Organizer abandons one of several live games

- **WHEN** the competition organizer confirms abandonment of one of several live games
- **THEN** the selected game ends with its saved score and other games remain playable

#### Scenario: A participant abandons their game

- **WHEN** any participant confirms abandonment of a live game in an open competition
- **THEN** that game shows Abandoned with its saved score and elapsed time and other games remain playable

#### Scenario: Abandonment conflicts with scoring

- **WHEN** a winning point and an abandonment request race
- **THEN** the first terminal transition wins and subsequent requests preserve that result and end time

#### Scenario: Unauthorized caller attempts abandonment

- **WHEN** a registered player who is neither a participant nor the competition organizer requests abandonment
- **THEN** the request is denied and the game remains unchanged

#### Scenario: A doubles partner abandons a live 2v2 match

- **WHEN** any of the four participants confirms abandonment of a live `2v2` Badminton match
- **THEN** the match becomes abandoned with its current period scores preserved and no winner

### Requirement: Take over scoring of a game in progress

In a `single` (one-scorer) match in progress in an open competition, any participant (`1v1` or `2v2`) SHALL be able to become the game's scorer from web, phone, or paired watch. The change SHALL save atomically with a new competition revision, reach other viewers, and preserve the score. Only one participant SHALL be the scorer at a time.

#### Scenario: The wearer did not create the game

- **WHEN** another participant created a one-scorer game from the web and the wearer chooses Score from this watch
- **THEN** the wearer becomes the organizer, the watch enables gesture scoring, and the former organizer's controls become read-only

#### Scenario: The former organizer is notified

- **WHEN** a participant takes over scoring in a one-scorer game
- **THEN** the former organizer's open views show who is now scoring, and each of their devices with match alerts enabled receives one notification

#### Scenario: Points in flight from the former organizer

- **WHEN** the former organizer's unconfirmed point arrives after the takeover
- **THEN** the backend rejects it and that client rolls it back

#### Scenario: Ended or finished game

- **WHEN** a participant tries to take over a finished, abandoned or ended game
- **THEN** the backend rejects the request and keeps the organizer

#### Scenario: The game uses two watches

- **WHEN** a participant attempts to take over the organizer role while the game is in two-watch mode
- **THEN** the system rejects the request and the game keeps its organizer and mode

#### Scenario: A doubles participant takes over scoring

- **WHEN** one of the four participants in a one-scorer `2v2` Badminton match selects Take over scoring
- **THEN** that participant becomes the active scorer, the former scorer's controls become read-only, and all viewers reconcile the new scorer
