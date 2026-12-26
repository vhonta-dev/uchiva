# Spec Delta

## ADDED Requirements

### Requirement: Promote to or step down from operator role

On an open competition, an approved registered viewer or roster `player` SHALL be able to enable the `operator` role from web, Android, or iPhone/iPad. An `operator` not scoring another pair's in-progress game SHALL be able to step down: operators with any played game in that competition SHALL demote to `player` (preserving games, wins, and their own live game), while operators with no played games SHALL leave the roster. Each transition SHALL advance the competition revision.

#### Scenario: A non-roster viewer joins an open competition as an operator

- **WHEN** an approved registered viewer not on an open competition's roster selects Join as operator
- **THEN** the backend adds them to the roster with role `operator`, advances the competition revision, and enables them to both play games and operate games for other competitors

#### Scenario: An existing roster player enables operator permissions

- **WHEN** a roster `player` on an open competition enables the operator role
- **THEN** the backend updates their roster role to `operator`, advances the competition revision, and lets them start or take over games for other pairs while preserving their win history and playing eligibility

#### Scenario: An operator who has played games steps down

- **WHEN** an `operator` who has already played at least one game (finished, abandoned, or in-progress) in an open competition and is not operating another pair's live game selects Leave operator role
- **THEN** the backend updates their roster role to `player`, advances the competition revision, preserves all played games and win counts, and keeps any live game they are playing themselves active

#### Scenario: An operator who has never played steps down

- **WHEN** an `operator` with no played games in an open competition and no live operated match for other competitors selects Leave operator role
- **THEN** the backend removes their roster entry and advances the competition revision

#### Scenario: An operator attempts to step down while operating another pair's live game

- **WHEN** an `operator` who is currently the active scorer of an in-progress game between two other competitors attempts to leave the operator role
- **THEN** the backend rejects the request until that game ends or another eligible scorer takes over

#### Scenario: Already an operator or competition ended

- **WHEN** a user who already holds role `operator` requests joining as operator, or any caller requests promoting or stepping down on an ended competition
- **THEN** the backend rejects the request without changing the roster

### Requirement: Score a game in courtside mode

When a game uses `courtside` mode, web, Android phone and tablet, and iPhone and iPad apps SHALL present a full-bleed split-court scoreboard for the active scorer with oversized scores, full-panel point taps, serving and `Switch hands` cues, `Guest` badges, local `Swap sides`, `Undo` and `Redo`, screen wake lock while live, and an optional client-local **Courtside Lock** toggle. On iPhone, `courtside` games SHALL NOT start or replace another game's Live Activity.

#### Scenario: Operator starts a courtside game while playing their own match

- **WHEN** a playing `operator` is in an active game of their own and starts a second game for two other competitors in `courtside` mode on their signed-in phone, tablet, or web browser
- **THEN** the backend saves the second game with `scoringMode: "courtside"` without conflicting with the operator's own live game
- **AND** the client opens the full-bleed split-court Courtside scoreboard and keeps the screen awake while the game is in progress

#### Scenario: Guest scores a match using Courtside Lock on the operator's device

- **WHEN** the operator enables Lock screen on a `courtside` scoreboard and hands the phone or tablet to a guest
- **THEN** navigation chrome, menus, and back gestures are disabled while `+1` scoring for both players, local `Swap sides`, `Undo`, and `Redo` remain active
- **AND** holding Unlock for two seconds restores normal navigation without affecting the saved game state

#### Scenario: Guest finishes or rematches a locked courtside game

- **WHEN** a locked `courtside` game reaches a winning score
- **THEN** the locked view offers `Rematch` and `Finish` alongside Unlock, and starting a rematch opens the new `courtside` game at 0–0 in the same scoreboard view

#### Scenario: iPhone preserves the operator's Live Activity while displaying a courtside game

- **WHEN** a playing `operator` has an active iPhone Live Activity for their own live match and opens a `courtside` match for two other players on the same iPhone
- **THEN** the iPhone does not replace or end the Live Activity for the operator's own match

#### Scenario: Courtside game ends or is abandoned remotely while locked

- **WHEN** a locked `courtside` game is abandoned or its competition ends from another device
- **THEN** the scoreboard displays the saved outcome and provides a clear unlock control to return to the competition

### Requirement: Adapt competition views for iPad and Android tablets

The native Apple app SHALL run natively on iPad alongside iPhone in both portrait and landscape orientations, and the Android app and responsive web dashboard SHALL adapt competition detail and Courtside scoreboards to wide tablet and landscape phone viewports without forcing portrait-only layouts.

#### Scenario: Open Uchiva on iPad or an Android tablet in landscape

- **WHEN** a signed-in user opens a competition or a `courtside` scoreboard on iPad, an Android tablet, or a tablet web browser in landscape orientation
- **THEN** competition browsing and detail use an adaptive wide-screen layout and the `courtside` scoreboard fills the viewport with a side-by-side split court scaled for table visibility

#### Scenario: Rotate a phone to landscape during a courtside match

- **WHEN** a scorer rotates an iPhone or Android phone to landscape while viewing a `courtside` scoreboard
- **THEN** the scoreboard reflows into a side-by-side split-court layout without losing pending scoring state or Courtside Lock state

## MODIFIED Requirements

### Requirement: Create and browse competitions

A registered player SHALL be able to create an open `free-form` competition with at least two distinct competitors across registered `player`s, registered `operator`s, and competition-scoped `guest`s. Every `operator` SHALL count as an eligible competitor in addition to holding operator permissions. The creator SHALL be its organizer and join as `player` (default) or `operator`. Competition reads SHALL include each roster member's role across web, Android, and iPhone/iPad.

#### Scenario: Open a competition for a group

- **WHEN** a registered player creates a competition with three distinct registered players
- **THEN** the system saves the roster, organizer, and `free-form` type and makes the open competition visible across clients

#### Scenario: Open a competition as a playing operator with one guest

- **WHEN** a registered organizer creates a competition as an `operator` with one `guest` (or one registered `player`)
- **THEN** the backend accepts the two-competitor roster, saves the organizer with role `operator` and the opponent with their role, and makes the open competition visible across clients

#### Scenario: Open a competition with legacy registered-only input

- **WHEN** a client submits only `playerIds` containing at least two distinct approved registered players
- **THEN** the backend creates the competition with every submitted member assigned role `player`

#### Scenario: Roster is invalid

- **WHEN** a request contains fewer than two total roster members (`player` plus `operator` plus `guest`), duplicates a registered player across roles, references an unknown or unapproved player, omits the organizer when roles or guests are specified, or includes a blank or duplicate guest name
- **THEN** the backend rejects the request without creating a competition

#### Scenario: Caller has no registered profile

- **WHEN** an anonymous or unregistered caller requests competition data or tries to create a competition or game
- **THEN** the backend denies access

### Requirement: Add a game to an open competition

A roster `player` SHALL be able to start their own game against any distinct roster member (`player`, `operator`, or `guest`) to 11 or 21. A roster `operator` SHALL be able to start a game between any two distinct roster members (`player`, `operator`, or `guest`), including themselves or two other competitors, to 11 or 21. The starter SHALL be the game organizer, and clients SHALL open the new 0–0 scoreboard on success.

#### Scenario: A roster member starts their own game

- **WHEN** a roster `player` or `operator` selects themselves and any distinct roster member (`player`, `operator`, or `guest`) and a valid target in an open competition
- **THEN** the backend adds the game without changing other games in the competition

#### Scenario: A roster operator starts a game for two other competitors

- **WHEN** a roster `operator` selects two distinct roster members (neither of whom is the operator) and a valid target in an open competition
- **THEN** the backend creates the game in the requested non-two-watch scoring mode (`single` or `courtside`) with the operator as game organizer without changing other games in the competition

#### Scenario: A registered player creates a game for two others

- **WHEN** a signed-in roster `player` (not an `operator`) submits a game for two other roster members
- **THEN** the backend rejects the request and creates no game or invitation

#### Scenario: Game setup is invalid

- **WHEN** a caller supplies a duplicate competitor or a member outside the roster, lacks `operator` role while absent from the pairing, or supplies a target other than 11 or 21
- **THEN** the backend rejects the request without creating a game

#### Scenario: Creation succeeds from competition detail

- **WHEN** a player or operator creates a game in web, Android phone or tablet, or iPhone or iPad
- **THEN** the app opens that game's scoreboard at 0–0

### Requirement: Guide competition creation

Competition creation forms on web, Android, and iPhone/iPad SHALL include the organizer automatically (`Player` default or `Operator`), let the organizer assign other registered users as `Player` or `Operator`, and allow adding or removing `Guest` entries. With at least two total roster members (`Player`, `Operator`, and `Guest`), the form SHALL offer a combined matchup-and-date name suggestion that fills an editable name field.

#### Scenario: Create a competition with one opponent

- **WHEN** a signed-in player selects one other eligible player and submits a valid name
- **THEN** the competition opens with both players in the roster and retains the signed-in player as organizer

#### Scenario: Create a competition as operator with one guest

- **WHEN** a signed-in organizer switches their own role to `Operator`, adds one guest name, and submits a valid competition name
- **THEN** the form enables creation, the matchup suggestion includes both the organizer and the guest, and submitting opens the saved competition

#### Scenario: Select a name suggestion

- **WHEN** the organizer applies the combined suggestion and edits it
- **THEN** the form uses the edited name when submitted

#### Scenario: Change the roster before applying the suggestion

- **WHEN** the organizer adds or removes roster members (`Player`, `Operator`, or `Guest`)
- **THEN** the suggestion button updates for the current roster size (including operators and guests) and disappears below two total members while keeping any text already typed in the name field

#### Scenario: Return from the newly created competition

- **WHEN** creation succeeds on any client
- **THEN** the client opens the saved competition and provides a compact Back to competitions control with an accessible label

### Requirement: Set up a game from the competition roster

Web, Android, and iPhone/iPad apps SHALL show Start a game in open competitions to all registered roster members (`player` and `operator`), listing all roster members (`player`, `operator`, and `guest`) as eligible competitors with role badges. A `player` SHALL be fixed as one competitor; an `operator` SHALL be able to choose any two distinct competitors (including themselves, or the preselected pair when only two roster members exist).

#### Scenario: Start a game with exactly two roster members

- **WHEN** a roster `player` or `operator` opens Start a game in an open competition with exactly two roster members (for example, one `operator` and one `guest`)
- **THEN** the app preselects that pair and lets the caller choose target and scoring mode without manually picking players

#### Scenario: Start a game with more than two roster members

- **WHEN** a roster `player` opens an open competition with more than two members (including `operator` and `guest` members)
- **THEN** the app shows the signed-in member and lets them select any other roster member (`player`, `operator`, or `guest`) as opponent before starting a game

#### Scenario: Operator starts a game with more than two roster members

- **WHEN** a roster `operator` opens Start a game in an open competition with three or more roster members
- **THEN** the app lets the operator choose Player A and Player B from all roster members (including themselves, other players/operators, and guests) and opens the new scoreboard on submit

### Requirement: Show competition wins on the roster

Web, Android, and iPhone/iPad competition detail SHALL show every roster member (`player`, `operator`, and `guest`) with their total game wins in that competition, including zero, marking `operator` members with an Operator badge and `guest` members with a Guest badge. Each saved finished game SHALL count once for its winner, including finished rematches.

#### Scenario: View a roster with mixed game results

- **WHEN** a player opens a competition with a finished game, a finished rematch, an active game, and an abandoned game
- **THEN** each finished game contributes one win to its saved winner, active and abandoned games contribute zero, and players with no wins display zero
- **AND** the same totals appear when the competition is ended and reopened for viewing

#### Scenario: View a roster containing players, operators, and guests

- **WHEN** a viewer opens a competition whose roster has registered players, playing operators, and guests
- **THEN** every roster member displays their competition win total (including zero), operators show an Operator badge, and guests show a Guest badge

#### Scenario: Undo or redo a winning point

- **WHEN** the organizer undoes a winning point and later redoes it
- **THEN** the roster removes and restores that game's win as the updated saved results arrive

#### Scenario: View another competition

- **WHEN** a roster member also won games in a different competition
- **THEN** those games are excluded from the displayed total

### Requirement: Take over scoring of a game in progress

In a `single` or `courtside` game in progress in an open competition, any registered playing participant (`player` or `operator`) or any roster `operator` SHALL be able to become the game's scorer from web, phone, tablet, or (for `single` games only) a paired watch. The change SHALL save atomically with a new competition revision, preserve the score and mode, and notify the actual former scorer. Only one registered user SHALL be the active scorer at a time.

#### Scenario: The wearer did not create the game

- **WHEN** another user created a `single` game and a registered participant or roster `operator` chooses Score from this watch
- **THEN** the wearer becomes the active scorer, the watch enables gesture scoring, and the former scorer's controls become read-only

#### Scenario: Another operator or participant takes over a courtside game

- **WHEN** a `courtside` game is in progress and a registered playing participant or another roster `operator` selects Take over scoring from web, phone, or tablet
- **THEN** that user becomes the active scorer while keeping `courtside` mode and the saved score, the former scorer's controls become read-only, and the former scorer receives the takeover notification if alerts are enabled

#### Scenario: The former organizer is notified

- **WHEN** a participant or operator takes over scoring in a `single` or `courtside` game
- **THEN** the former scorer's open views show who is now scoring, and each of their devices with switch-hands alerts enabled receives one notification

#### Scenario: Points in flight from the former organizer

- **WHEN** the former scorer's unconfirmed point arrives after the takeover
- **THEN** the backend rejects it and that client rolls it back

#### Scenario: Ended or finished game

- **WHEN** a participant or operator tries to take over a finished, abandoned, or ended game
- **THEN** the backend rejects the request and keeps the scorer

#### Scenario: The game uses two watches

- **WHEN** a participant or operator attempts to take over scoring while the game is in `two-watch` mode
- **THEN** the system rejects the request and the game keeps its scorer and mode

#### Scenario: Non-roster viewer attempts takeover

- **WHEN** a registered viewer who is neither a playing participant nor a roster `operator` requests scoring takeover
- **THEN** the backend rejects the request and preserves the current scorer

### Requirement: Select a game scoring mode

Game setup on web, Android, and iPhone/iPad SHALL offer **One scorer** (`single`) and **Courtside device** (`courtside`) for any valid pairing, plus **Each player scores their own points** (`two-watch`) when both competitors are registered (`player` or `operator`) and the starter is one of them. Watch readiness SHALL be checked only when `two-watch` is eligible; starting a game for two other players while already playing a live game SHALL preselect `courtside`.

#### Scenario: Both players have recent watch readiness

- **WHEN** game setup identifies two registered competitors (`player` or `operator`, including the starter) whose signed-in phones have recently confirmed compatible paired watches
- **THEN** the app preselects **Each player scores their own points** (`two-watch`), including for a mixed Wear OS and Apple Watch pair, while still allowing **One scorer** or **Courtside device**

#### Scenario: Readiness is missing or stale

- **WHEN** either registered competitor's watch readiness cannot be confirmed
- **THEN** the app defaults to **One scorer** and still allows selecting `two-watch` or `courtside`
- **AND** the app does not expose an opponent's device details or assume that a missing signal means the player has no watch

#### Scenario: Readiness changes after an explicit selection

- **WHEN** a readiness update arrives after the organizer selects a mode for the draft, or after the game is saved
- **THEN** the update does not replace the explicit choice or change the saved game's mode

#### Scenario: Playing operator starts a courtside match for others while playing their own game

- **WHEN** an `operator` who currently has an in-progress game as a competitor opens Start a game and selects two other competitors
- **THEN** the app skips watch readiness, omits `two-watch`, and preselects **Courtside device** (`courtside`) while still allowing **One scorer** (`single`)

#### Scenario: Create from an older client

- **WHEN** a client starts a game without specifying a scoring mode
- **THEN** the game starts with **One scorer** (`single`)

#### Scenario: Start a quick rematch

- **WHEN** the organizer starts a rematch from a confirmed result
- **THEN** the new game starts with the mode last saved for the source game (including `courtside`)
- **AND** the successor has its own point claims and available corrections

#### Scenario: Ineligible game attempts two-watch mode

- **WHEN** a client submits `scoringMode: "two-watch"` for a game whose starter is not one of the two competitors or where either competitor is a `guest`
- **THEN** the backend rejects the request without creating a game

### Requirement: Change scoring mode during a game

Only the game organizer SHALL be able to switch an in-progress game in an open competition among eligible scoring modes (`single`, `courtside`, and — when both competitors are registered `player` or `operator` accounts with one of them as scorer — `two-watch`). A mode change SHALL keep the organizer and saved score, increment the mode version, and make prior-mode uncommitted actions ineligible.

#### Scenario: The organizer steps in when a player drops

- **WHEN** the organizer selects **Switch to one scorer** in a live two-watch game
- **THEN** the same game continues with the organizer scoring for either player
- **AND** the organizer is told to check any rally that was still pending before continuing

#### Scenario: Organizer switches a single-scorer game to courtside mode

- **WHEN** the active scorer selects Switch to courtside mode on a live `single` game from web, phone, or tablet
- **THEN** the game switches to `courtside` mode while keeping its saved score and organizer, removes itself from watch active-game discovery, and opens the full-bleed Courtside scoreboard

#### Scenario: Organizer switches a courtside game back to one scorer

- **WHEN** the active scorer switches a live `courtside` game to `single` mode from web, phone, or tablet
- **THEN** the game returns to `single` mode while keeping its saved score and organizer and becomes discoverable on the organizer's watch again

#### Scenario: Playing operator enables two-watch mode in their own match

- **WHEN** an `operator` playing against another registered user (`player` or `operator`) switches their live game to `two-watch`
- **THEN** the backend saves `two-watch` mode and allows each player to score their own points

#### Scenario: An earlier point or correction reaches the server late

- **WHEN** a point or correction submitted under an earlier scoring mode reaches the backend after the switch
- **THEN** an already recorded action is acknowledged without repeating it, and an uncommitted action is rejected without changing the score
- **AND** this holds even if the organizer has since switched back to the earlier mode

#### Scenario: The other watch becomes available again

- **WHEN** a player reconnects or reports readiness while the organizer is scoring alone
- **THEN** the current mode stays active until the organizer explicitly switches back to two-watch scoring

#### Scenario: A mode change is ineligible

- **WHEN** someone other than the game organizer requests a mode change, the game or competition is no longer live, or `two-watch` is requested for an operator-for-others or `guest` match
- **THEN** the backend rejects the request and preserves the mode, organizer, and score

### Requirement: Limit players to one live game

Each competitor (`player`, `operator`, or `guest`) SHALL participate as a playing competitor in at most one new in-progress game across all competitions. Playing in an in-progress game SHALL NOT prevent a roster `operator` from simultaneously starting or scoring in-progress games between other available competitors. Existing overlapping games SHALL remain accessible for resolution.

#### Scenario: Concurrent games involve one player

- **WHEN** game creation or a reopening request races with another game involving either playing competitor (including a playing `operator` or `guest`)
- **THEN** at most one new active game is saved and the rejected attempt creates no game, invitation, or correction history

#### Scenario: Operator plays one game while operating another simultaneously

- **WHEN** a roster `operator` is playing an in-progress game against Opponent A and starts a second game between Competitor B and Competitor C
- **THEN** the backend accepts the second game and both games remain independently playable and scorable at the same time

#### Scenario: A game ends

- **WHEN** a game finishes or is abandoned
- **THEN** its participants can start another game if they have no other active game

#### Scenario: A previously finished game is corrected

- **WHEN** undoing a terminal result would reopen a game while either playing competitor has another active game
- **THEN** the system rejects the correction and preserves the saved result

#### Scenario: Players already have overlapping live games

- **WHEN** players have multiple live games from before the restriction
- **THEN** the system exposes those games to their participants for resolution and prevents adding further overlapping games
