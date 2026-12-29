# competitions Specification

## Purpose

Let registered players organize competitions, play multiple games, and see scores and results on the web and Android phone apps.

## Requirements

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

#### Scenario: Open a competition with players, guests, and an operator

- **WHEN** a registered player creates a competition as an `operator` with one registered `player` and one `guest` (or two `guest`s)
- **THEN** the system saves the roster roles, organizer, and `free-form` type and makes the open competition visible across clients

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

#### Scenario: A roster player starts a game against a guest

- **WHEN** a roster `player` selects themselves and a roster `guest`, a valid target, and One scorer mode in an open competition
- **THEN** the backend adds the game in `single`-scorer mode with the registered player as organizer and opens the scoreboard at 0–0

### Requirement: Start a rematch

Only the game organizer SHALL be able to start a rematch from their finished game in an open competition, provided they are a registered playing participant or a roster `operator`. The backend SHALL create at most one direct successor with the same competitors, organizer, scoring mode, and target at 0–0. Clients SHALL offer Rematch only to the eligible organizer and open the successor on success.

#### Scenario: Start a rematch from a finished game

- **WHEN** the game organizer who played selects Rematch from a finished game in an open competition
- **THEN** the backend creates a new game with the original players and point target, records the same organizer for the rematch, preserves the finished result, and the client opens the new scoreboard at 0–0

#### Scenario: Operator starts a rematch from a finished game

- **WHEN** the game organizer who operated a finished game selects Rematch in an open competition
- **THEN** the backend creates a new game with the original competitors, target, `single`-scorer mode, and the same operator as game organizer, preserves the finished result, and opens the new scoreboard at 0–0

#### Scenario: A different player views or requests a rematch

- **WHEN** a non-organizer player or operator views an eligible scoreboard or sends a rematch request directly
- **THEN** the app hides Rematch and the backend denies the request without creating a game

#### Scenario: The source game or competition is ineligible

- **WHEN** the organizer requests creation of a rematch for a game outside the competition, a game that has no winner, or a game in an ended competition
- **THEN** the backend rejects the request without creating a game

#### Scenario: Another device already started the rematch

- **WHEN** authorized requests for the same source reach the backend more than once, including concurrently
- **THEN** the backend saves one direct successor and reuses it for eligible requests, with one saved invitation per applicable registered recipient and one rematch history link

#### Scenario: A stale request refers to a corrected result

- **WHEN** a client sends a request for a specific saved result that has since been corrected and no rematch was created for that request
- **THEN** the system rejects the stale request and refreshes the source before the organizer can choose again

#### Scenario: Start another game after a rematch

- **WHEN** the successor finishes and its eligible organizer rematches it
- **THEN** a new direct successor starts at 0–0 and all earlier results stay in the competition history

### Requirement: Record one point

In **One scorer**, only the current scorer SHALL be able to award either player a point. The game organizer is the scorer until another participant takes over. In **Each player scores their own points**, either participant SHALL be able to claim a point credited to themselves. The backend SHALL require an in-progress game in an open competition, save each increment atomically with the resulting game state, and apply a retried scoring action at most once.

#### Scenario: Organizer awards a point

- **WHEN** the organizer awards one point to a participating player in an in-progress one-scorer game
- **THEN** the backend increments only that player's score by one and returns the saved game state

#### Scenario: A player awards their own point

- **WHEN** either participant submits a valid claim for their own point in an in-progress two-watch game
- **THEN** the backend increments that participant's score by one and returns the saved game state

#### Scenario: Scoring action is retried

- **WHEN** a successful scoring action is resubmitted by the same actor with the same action identifier and payload, including after the game has finished
- **THEN** the backend recognizes the existing action without awarding another point

#### Scenario: Scoring is rejected

- **WHEN** a caller lacks scoring permission in the current mode, the recipient is ineligible, or a new point is submitted for a terminal game
- **THEN** the backend rejects the request and preserves the score

### Requirement: Determine ties and winners

The backend SHALL determine the outcome from recorded points. Equal scores after play begins SHALL be reported as tied while the game stays in progress. A game SHALL finish with a winner as soon as a player reaches or exceeds the game's target and leads by at least two points.

#### Scenario: Tied near the target

- **WHEN** a scoring action makes a game to 11 reach 10–10
- **THEN** both clients can display a tie and the organizer can continue scoring

#### Scenario: Target reached with a one-point lead

- **WHEN** a scoring action makes a game to 11 reach 11–10
- **THEN** the game remains in progress

#### Scenario: Two-point lead beyond the target

- **WHEN** a scoring action makes a game to 21 reach 22–20
- **THEN** the backend records the leader as the winner, finishes the game, and leaves the competition open

### Requirement: End a competition explicitly

Only the organizer SHALL be able to end an open competition. Ending SHALL atomically mark every in-progress game as abandoned, save its current score without a winner, and preserve finished results. Ended competitions SHALL accept no new games or scoring actions.

#### Scenario: Organizer ends a competition with unfinished games

- **WHEN** the organizer ends a competition containing finished and in-progress games
- **THEN** the competition ends, unfinished games show Abandoned with their saved scores, and finished games retain their results

#### Scenario: A different player attempts to end the competition

- **WHEN** a registered player other than the organizer attempts to end an open competition
- **THEN** the backend denies the operation and preserves the competition and game states

#### Scenario: A game is added after competition closure

- **WHEN** a registered player attempts to add a game to an ended competition
- **THEN** the backend rejects the request without creating a game

### Requirement: Name a competition

A competition SHALL have a non-blank name. The API SHALL require a name on creation, trim surrounding whitespace, and return the stored name on list and detail reads. The web and Android phone apps SHALL collect the name during creation and display it in competition lists and details.

#### Scenario: Create a named competition

- **WHEN** a registered player submits a valid roster and the name " Friday Doubles "
- **THEN** the system stores "Friday Doubles" and shows it on web and Android phone

#### Scenario: Competition name is invalid

- **WHEN** the creation request omits the name or supplies a null, non-string, empty, or whitespace-only name
- **THEN** the backend rejects the request without creating a competition

### Requirement: Require competition membership for games

Every game SHALL belong to exactly one existing competition. The system SHALL expose game creation and rematches only within open competitions.

#### Scenario: Attempt to create a standalone game

- **WHEN** a client submits a game through the retired standalone API or references a nonexistent competition
- **THEN** the request fails and no game is created

#### Scenario: Browse games for a competition

- **WHEN** a registered player opens a competition on web or Android phone
- **THEN** the client displays that competition's games by creation time, newest first, with a consistent order for games created at the same time

#### Scenario: A game or rematch is added

- **WHEN** a saved game or rematch first appears in the competition's game list
- **THEN** the list places it by its creation time immediately and keeps the same ordering after refresh

### Requirement: Migrate existing competitions and games

The upgrade SHALL permanently delete all standalone games and their scores. It SHALL assign each existing unnamed competition the name "Competition " followed by its full competition ID and preserve its roster, games, scores, and status.

#### Scenario: Upgrade with both kinds of games

- **WHEN** existing data contains standalone games and open and ended competitions with games
- **THEN** standalone games and their scores are gone, and every existing competition can be read under its generated name with its original roster and game data

### Requirement: Display persistent game elapsed time

The web and Android phone scoreboards SHALL display wall-clock elapsed time from server-recorded game creation and freeze it at the recorded finish or abandonment time.

#### Scenario: Reopen a running game

- **WHEN** a player reloads a running game or opens it on another client
- **THEN** the timer resumes from the original creation time

#### Scenario: Game reaches a terminal state

- **WHEN** the winning point is saved, the game is abandoned, or its competition ends while it is active
- **THEN** its timer freezes at that transition and remains stable after reload

#### Scenario: A rematch starts

- **WHEN** a player starts a rematch
- **THEN** the new game starts a new timer and the previous result keeps its original elapsed time

#### Scenario: Historical duration is unavailable

- **WHEN** a player opens an older finished game with no recorded finish time
- **THEN** its score and result remain visible and duration is shown as unavailable

### Requirement: Abandon a single game

Either registered game participant, the current game organizer (including an `operator` scoring the game), or the competition organizer SHALL be able to confirm abandonment of an in-progress game from web or phone, and participants or an operating wearer from their paired watches. The system SHALL save its score, history, and end time without a winner while leaving other games running.

#### Scenario: Organizer abandons one of several live games

- **WHEN** the competition organizer confirms abandonment of one of several live games
- **THEN** the selected game ends with its saved score and other games remain playable

#### Scenario: A participant abandons their game

- **WHEN** either participant confirms abandonment of a live game in an open competition
- **THEN** that game shows Abandoned with its saved score and elapsed time and other games remain playable

#### Scenario: Operator abandons a live game they are scoring

- **WHEN** an operator scoring an in-progress game confirms abandonment from web, phone, or paired watch
- **THEN** the game shows Abandoned with its saved score and elapsed time and other games in the competition remain playable

#### Scenario: Abandonment conflicts with scoring

- **WHEN** a winning point and an abandonment request race
- **THEN** the first terminal transition wins and subsequent requests preserve that result and end time

#### Scenario: Unauthorized caller attempts abandonment

- **WHEN** a registered player who is neither a participant, the game's active scorer, nor the competition organizer requests abandonment
- **THEN** the request is denied and the game remains unchanged

### Requirement: Present scoreboard results consistently

The web and Android phone scoreboard SHALL emphasize player names, scores, point controls, and elapsed time. The scoreboard SHALL present a running timer in amber and a stopped timer in red, with accessible timer state and visible terminal result labels. The active screen SHALL omit the visible Scoreboard heading and standalone Live label and emphasize Abandon game for the organizer. The finished scoreboard SHALL dim the runner-up and show a static spark halo around the winning score.

#### Scenario: Game is won while the scoreboard is open

- **WHEN** either app displays a transition from active play to finished
- **THEN** the winning counter plays a celebration before settling into its static halo and the runner-up stays readable
- **AND** with reduced motion enabled the scoreboard shows the static treatment immediately

#### Scenario: Player opens a completed scoreboard

- **WHEN** a player opens a finished or abandoned game
- **THEN** a finished game shows its static winner treatment and an abandoned game shows no winner treatment

#### Scenario: Organizer views a running game

- **WHEN** the organizer opens a game in progress
- **THEN** the timer is amber, the scoreboard emphasizes players and scores, and the prominent Abandon game action still requires confirmation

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

#### Scenario: Create a competition as operator for two guests

- **WHEN** a signed-in organizer switches their own role to `Operator`, adds two distinct guest names, and submits a valid competition name
- **THEN** the competition opens with both guests as competitors and the signed-in user as organizer and `operator`

#### Scenario: Create a competition with one guest opponent

- **WHEN** a signed-in organizer keeps their role as `Player`, adds one guest name, and submits a valid competition name
- **THEN** the competition opens with the organizer as `player` and the guest as `guest`

### Requirement: Suggest accepted friends for a new roster

The web and Android phone creation forms SHALL present registered accepted friends of the organizer as checked suggestions when relationship data is available. The forms SHALL allow each suggestion to be deselected and every other registered player to be selected manually. The submitted roster SHALL contain the organizer and the checked players.

#### Scenario: An organizer has accepted and pending relationships

- **WHEN** an organizer opens the creation form with an accepted friend and a pending request
- **THEN** the accepted friend is checked in the suggestions while the pending player remains available for manual selection

#### Scenario: Organizer removes a suggested friend

- **WHEN** the organizer unchecks a suggested friend and creates the competition with an otherwise valid roster
- **THEN** the submitted roster omits that friend

#### Scenario: Relationship data is unavailable

- **WHEN** the organizer opens a form that cannot retrieve relationships
- **THEN** the registered player list remains usable to create a competition manually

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

### Requirement: Remind players to switch hands

The web and Android phone game screens SHALL display Switch hands while an in-progress game's saved score is at a switch-hands boundary under the shared rule in `switch-hands-alerts`. The backend SHALL return the saved flag with each game, and clients SHALL display that flag instead of computing their own. The reminder SHALL clear outside those scores and when the game stops.

#### Scenario: Reach a reminder boundary

- **WHEN** an in-progress game to 11 reaches 1–1 or an in-progress game to 21 reaches 3–2
- **THEN** the game screen displays Switch hands

#### Scenario: Score outside a reminder boundary

- **WHEN** an in-progress game to 11 goes from 1–1 to 2–1
- **THEN** the reminder clears

#### Scenario: Deuce

- **WHEN** an in-progress game to 11 goes from 10–10 to 11–10
- **THEN** the game screen displays Switch hands

### Requirement: Reconcile competition state after missed updates

The web and Android phone apps SHALL reconcile the selected competition with the saved snapshot on connect, reconnect and foreground resume. They SHALL continue foreground refresh when live notifications are unavailable and preserve the last confirmed state while reconnecting. Older, duplicate, or unrelated notifications SHALL never roll back an accepted score or change the viewing target.

#### Scenario: A notification is unavailable or missed

- **WHEN** a game changes while a client is disconnected, backgrounded, or misses a notification while connected
- **THEN** on resume or foreground reconciliation the client shows the latest saved state without replaying point mutations

#### Scenario: Duplicate or unordered notifications arrive

- **WHEN** a client receives repeated notifications or an older notification after observing a newer saved state
- **THEN** the client preserves or advances its saved state without changing the saved score or showing a second result transition

#### Scenario: A saved mutation cannot notify observers immediately

- **WHEN** notification delivery fails after the database accepts a valid mutation
- **THEN** the mutation still succeeds for its caller and observers catch up through the existing read path

### Requirement: Correct a game from web or phone

Web, Android phone, and iPhone scoreboards SHALL offer labeled Undo and Redo actions to viewers with permission to apply the server's eligible target in the current scoring mode. Clients SHALL reconcile score, winner, timer, reminders, and controls from the saved game revision.

#### Scenario: Correct across devices

- **WHEN** the organizer awards a point on one device and opens the same game on another
- **THEN** the second device offers Undo for the named player and both show the corrected score after saving

#### Scenario: Unavailable correction

- **WHEN** a viewer lacks authority or the game is locked
- **THEN** the viewer cannot invoke a correction and a locked result remains visible

#### Scenario: A newer action wins

- **WHEN** a stale correction conflicts with another device
- **THEN** the client refreshes the scoreboard and requires a fresh choice against the new target

#### Scenario: Unexpected disconnect

- **WHEN** a correction response is lost
- **THEN** the client reconciles or retries the same action once per identity and never targets a different event automatically

### Requirement: Show competition wins on the roster

Web, Android, and iPhone/iPad competition detail SHALL show every roster member (`player`, `operator`, and `guest`) with the number of game wins visible to the viewer in that competition, including zero, marking `operator` members with an Operator badge and `guest` members with a Guest badge. Each visible finished game SHALL count once for its winner, including finished rematches.

#### Scenario: View a roster with mixed game results

- **WHEN** a player opens a competition with a visible finished game, a visible finished rematch, an active game, and an abandoned game
- **THEN** each visible finished game contributes one win to its saved winner, active and abandoned games contribute zero, and players with no visible wins display zero
- **AND** the same totals appear when the competition is ended and reopened for viewing

#### Scenario: View a roster containing players, operators, and guests

- **WHEN** a viewer opens a competition whose roster has registered players, playing operators, and guests
- **THEN** every roster member displays their visible competition win total (including zero), operators show an Operator badge, and guests show a Guest badge

#### Scenario: Undo or redo a winning point

- **WHEN** the organizer undoes a winning point and later redoes it
- **THEN** viewers who can see the game see the roster remove and restore that game's win as the updated saved results arrive

#### Scenario: View another competition

- **WHEN** a roster member also won games in a different competition
- **THEN** those games are excluded from the displayed total

#### Scenario: Some finished games are hidden

- **WHEN** a competition includes finished games that the current viewer cannot open
- **THEN** the hidden games contribute no wins to that viewer's list or detail responses
- **AND** the approved Uchiva owner sees all saved wins in that competition

### Requirement: Dismiss a finished game for its participants

After a game has a saved winning result, its game organizer (playing participant or `operator`) SHALL be able to select **Finish** to dismiss the scoreboard for all registered playing participants and the game organizer. On web, Android phone, and iPhone, dismissal SHALL return affected viewers on that scoreboard to its competition while preserving the result for review and rematch.

#### Scenario: The organizer finishes a game for both players

- **WHEN** the organizer selects **Finish** and the dismissal is saved
- **THEN** both participants' open views of that scoreboard return to the competition, including on another device
- **AND** the saved score and winner stay visible in the competition's game list

#### Scenario: Operator finishes a game for registered players and themselves

- **WHEN** an operator selects **Finish** on a completed game and the dismissal is saved
- **THEN** open scoreboards belonging to the registered playing participants and the operator's other devices return to the competition
- **AND** the saved score and winner stay visible in the competition's game list

#### Scenario: A participant reconnects

- **WHEN** a participant misses the save and reconnects with that same scoreboard still selected
- **THEN** the app returns that view to the competition after reading the saved dismissal
- **AND** deliberately opening the saved game afterward shows the result without sending the player back again

#### Scenario: Another viewer is unaffected

- **WHEN** the organizer finishes a game while someone is viewing as a spectator or has another game open
- **THEN** that view stays in place

#### Scenario: The opponent exits locally

- **WHEN** the opponent leaves the scoreboard using a local exit
- **THEN** only their own view closes and the shared dismissal stays unset

#### Scenario: A finish request is ineligible

- **WHEN** someone other than the organizer requests shared dismissal, or a request refers to a winning result that has since been undone or rematched
- **THEN** the request is rejected and no shared dismissal is created for that attempt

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

#### Scenario: An operator takes over scoring from a player

- **WHEN** a registered player started a single-scorer game against a guest and a roster `operator` with access to that game chooses Take over scoring
- **THEN** the operator becomes the active scorer, the former player's scoring controls become read-only, and the former player receives the takeover notification if alerts are enabled

#### Scenario: A registered player takes over scoring from an operator

- **WHEN** an operator is scoring a live game between two registered players and one of the playing participants selects Take over scoring or Score from this watch
- **THEN** that participant becomes the active scorer and the former operator loses scoring controls
- **AND** the former operator receives a takeover notification if alerts are enabled, with game details only if they can still view the game

### Requirement: Reconcile competitions after participant deletion

When an account enters deletion, affected games and invitations SHALL become unavailable for play. Cleanup SHALL remove the deleted player's roster entries and matches, preserve unaffected games, and publish saved revisions for changed competitions. Web, Android phone, and Wear OS SHALL reconcile when a selected game becomes unavailable.

#### Scenario: An affected game is open

- **WHEN** a player views or tries to score a game involving an account pending deletion
- **THEN** the service rejects the write and the app clears the unavailable selection when it refreshes
- **AND** remaining players can keep scoring unaffected games in the same open competition

#### Scenario: A device missed the change

- **WHEN** a phone or paired watch reconnects with a queued action for an affected game
- **THEN** the action cannot create a point and the app reconciles with the remaining saved games

### Requirement: Resolve competition ownership on account deletion

A departing competition organizer SHALL be offered an optional transfer to an eligible active registered roster member (`player` or `operator`), excluding `guest` entries. The system SHALL recheck eligibility when applying the handoff. If there is no eligible registered successor, it SHALL close the competition and preserve unrelated saved results that do not identify the deleted account.

#### Scenario: The organizer selects an eligible successor

- **WHEN** the departing organizer confirms deletion with a successor who is still an active roster member at handoff
- **THEN** the successor becomes the organizer, the competition remains open, and unaffected games can continue

#### Scenario: Departing organizer transfers ownership to a roster operator

- **WHEN** a departing organizer selects an active registered `operator` on the roster as successor and confirms deletion
- **THEN** that operator becomes the competition organizer and the competition remains open

#### Scenario: No eligible successor is available

- **WHEN** the departing organizer skips transfer or the chosen successor is no longer eligible
- **THEN** deletion proceeds and the competition closes with unrelated completed results still accessible
- **AND** any unaffected live games in that competition end through normal closure behavior

#### Scenario: Competition has only guests besides the departing organizer

- **WHEN** an organizer of an open competition whose other roster entries are only `guest`s requests account deletion
- **THEN** no guest is offered as a handoff successor and deletion closes the competition

### Requirement: Score without collecting audio

Uchiva SHALL use manual scoring controls on web, Android phone, and Wear OS. The app SHALL neither request microphone access nor capture or process audio for scoring. Uchiva SHALL use visual, haptic, or platform accessibility feedback as appropriate to the device.

#### Scenario: Score with the current clients

- **WHEN** an authorized player opens a game and uses the manual point or correction controls
- **THEN** the app saves and reconciles the authorized action without requesting microphone access or generating spoken prompts

#### Scenario: Submit to a retired voice route

- **WHEN** a caller sends audio or a saved voice command to a retired scoring route
- **THEN** the service rejects the request without processing audio, writing a score, or publishing a competition revision

### Requirement: Receive live updates for saved competition changes

Web, Android phone, and iPhone apps SHALL refresh authorized saved competition state while viewing an open competition or scoreboard in the foreground, covering roster role updates, games, rematches, scores, finishes, abandonments, and closure. Registered participants and the game's `operator` viewing a source scoreboard SHALL follow a newly saved rematch they can view. Other viewers SHALL keep their selection.

#### Scenario: Another device saves a point or terminal result

- **WHEN** an organizer awards a point, finishes or abandons a game, or ends the competition while another signed-in device is viewing it
- **THEN** the observing web, Android phone, or iPhone view shows the saved score and outcome without requiring a manual refresh
- **AND** a viewer with a healthy live connection refreshes after the saved revision without waiting for a fallback poll

#### Scenario: Another device creates a game or rematch

- **WHEN** a new game or rematch is saved and another signed-in player is viewing the competition detail
- **THEN** the new game appears in the list and the saved results remain visible
- **AND** a viewer on another game's scoreboard stays on that scoreboard

#### Scenario: Roster changes while viewing an open competition

- **WHEN** a viewer joins as operator or the organizer adds a guest while another client views the open competition
- **THEN** observing clients refresh from the saved competition revision and display the updated roster without manual reload

#### Scenario: A participant follows a rematch

- **WHEN** the organizer starts a rematch while a participant is viewing the source scoreboard
- **THEN** the participant's client opens the scoreboard for the saved rematch, including after reconnecting if that scoreboard is still selected

#### Scenario: Operator starts a rematch while viewing on another device

- **WHEN** an operator starts a rematch from their watch while their phone or web browser is showing the source scoreboard, or while a registered participant is viewing the source scoreboard
- **THEN** each affected client opens the saved rematch scoreboard automatically

#### Scenario: A spectator stays or a player opens history

- **WHEN** a spectator sees the source scoreboard during a rematch or a player opens it after the rematch is already visible in saved state
- **THEN** the client keeps the source scoreboard selected

#### Scenario: Access is denied

- **WHEN** an anonymous, unregistered, or no longer authorized caller tries to establish or renew a live connection
- **THEN** the service rejects the connection and reveals no competition events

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

### Requirement: Accept one claim for the next rally

In two-watch scoring, the backend SHALL accept at most one point claim against the same confirmed rally history and scoring mode. The first valid claim to save SHALL award the point.

#### Scenario: Both players claim from the same score

- **WHEN** the two players submit distinct valid actions for the next rally from the same saved history
- **THEN** the backend awards one point for the first claim it saves and returns the confirmed score with a conflict for the second
- **AND** the second claim is not reapplied to the next rally

#### Scenario: A different player wins the next rally

- **WHEN** the other player sees the updated saved game and claims the next rally
- **THEN** the backend accepts that valid claim against the new history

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

### Requirement: Limit two-watch corrections to eligible rally points

Two-watch scoring SHALL use the game's shared undo and redo history. A participant SHALL be able to undo only their own recorded point if it is the latest eligible rally. A participant SHALL be able to redo only their own eligible undo. The organizer SHALL be able to correct either side according to the same history and result locks.

#### Scenario: The last point belongs to the requester

- **WHEN** a player requests undo for the exact latest eligible point they awarded to themselves
- **THEN** the backend removes that point and publishes the corrected score to both players

#### Scenario: The opponent scored next

- **WHEN** a player tries to undo their earlier point after the opponent's later point has saved
- **THEN** the backend preserves both points and the client shows the current eligible actions

#### Scenario: The organizer corrects the opponent's score

- **WHEN** the organizer undoes the other player's latest eligible point
- **THEN** only the organizer is offered the redo for that correction

#### Scenario: A saved undo can be redone

- **WHEN** an authorized player or the organizer redoes the exact latest eligible undo before a new point is saved
- **THEN** the original point is restored once to the same player and the game state is reconciled

#### Scenario: A point or correction is saved first

- **WHEN** a correction arrives with a history that has since changed
- **THEN** the backend rejects the stale action and the client refreshes without targeting a different point
- **AND** a newly saved rally clears redo for everyone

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

### Requirement: Promote to or step down from operator role

In a visible open competition, an approved registered viewer or roster `player` SHALL be able to enable the `operator` role from web, Android, or iPhone/iPad. An `operator` not scoring another pair's live game SHALL be able to step down. Operators with played games in that competition SHALL become `player` and keep their games, wins, and any live game they are playing. Operators with no played games SHALL leave the roster. Each transition SHALL advance the competition revision.

#### Scenario: A non-roster viewer joins an open competition as an operator

- **WHEN** an approved registered viewer not on a visible open competition's roster selects Join as operator
- **THEN** the backend adds them to the roster with role `operator`, advances the competition revision, and enables them to both play games and operate games for other competitors
- **AND** joining does not grant access to existing games they could not view as a spectator

#### Scenario: An existing roster player enables operator permissions

- **WHEN** a roster `player` on an open competition enables the operator role
- **THEN** the backend updates their roster role to `operator`, advances the competition revision, and lets them start games or take over visible games for other pairs while preserving their win history and playing eligibility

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

- **WHEN** a user who already holds role `operator` requests joining as operator, or any caller requests promoting or stepping down on an ended competition they can view
- **THEN** the backend rejects the request without changing the roster

#### Scenario: A viewer tries to join a hidden competition

- **WHEN** an approved account submits Join as operator for a competition they cannot view
- **THEN** the backend returns the missing-resource response without adding them to the roster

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

### Requirement: Sustain long-lived competition event streams without redundant reads

The backend SHALL validate competition event stream subscriptions using lightweight authorization and existence checks rather than loading full competition game histories on connect. Event streams SHALL use a multi-minute lease aligned with the platform ingress timeout (capped by the caller's session expiry) and SHALL tolerate transient client TCP backpressure without disconnecting healthy mobile viewers.

#### Scenario: A client connects or renews a competition event stream

- **WHEN** an authorized viewer opens `GET /api/competitions/:id/events`
- **THEN** the backend verifies the caller and competition without executing the full competition detail query and maintains the stream up to the configured multi-minute lease or session expiry

#### Scenario: A mobile viewer experiences transient TCP backpressure

- **WHEN** `response.write()` signals temporary write-buffer backpressure while emitting a revision hint or heartbeat
- **THEN** the backend waits for buffer drain instead of immediately terminating the subscriber's stream

### Requirement: Reconcile revisions without redundant snapshot refetches or duplicate streams

The backend SHALL return the saved competition revision on game mutation responses and in competition event stream `ready` notifications. Web, Android phone, and iPhone clients SHALL apply confirmed mutation responses and revision numbers in place, skip redundant snapshot refetches when an SSE `ready` revision matches the currently displayed revision, maintain at most one active live stream per watched competition on a device, and disable rapid fallback polling while the live stream is healthy.

#### Scenario: A player opens a competition and scores a point on Android phone, iPhone, or Web

- **WHEN** a client opens an open competition, establishes its live stream, and awards a point
- **THEN** the client shares one live stream for that competition (including across iPhone `NavigationStack` navigation between competition detail and scoreboard), applies the saved game and revision from the `POST /points` response directly, and does not issue redundant `GET /api/competitions/:id` refetches for the same revision

#### Scenario: A live stream reconnects with no missed changes

- **WHEN** a client's competition event stream reconnects and receives a `ready` event whose `revision` equals the client's saved revision
- **THEN** the client keeps its current snapshot without refetching the full competition

#### Scenario: A live stream reconnects after missed changes

- **WHEN** a client's competition event stream reconnects and receives a `ready` event whose `revision` exceeds the client's saved revision (or lacks a revision)
- **THEN** the client immediately refreshes the full saved competition snapshot

### Requirement: Add a guest to an open competition roster

The organizer of an open competition SHALL be able to add a non-registered `guest` competitor with a non-blank display name to the competition roster from web, Android phone, or iPhone. Each guest SHALL receive a competition-scoped UUID, SHALL NOT appear in the global player directory or friendships, and SHALL immediately be eligible as a competitor in new games of that competition.

#### Scenario: Organizer adds a guest to an open competition

- **WHEN** the competition organizer submits a non-blank guest name for an open competition
- **THEN** the backend saves the guest on that competition's roster with role `guest`, advances the competition revision, and shows the guest with a Guest badge on web, Android phone, and iPhone

#### Scenario: Guest name is blank or duplicates an existing guest in the competition

- **WHEN** the organizer submits an empty or whitespace-only guest name, or a name matching an existing guest in the same competition case-insensitively
- **THEN** the backend rejects the request without modifying the roster

#### Scenario: A non-organizer attempts to add a guest or competition is ended

- **WHEN** a player other than the competition organizer requests adding a guest, or the competition has ended
- **THEN** the backend rejects the request without modifying the roster

### Requirement: Present the operator scoreboard on web and phones

When an operator scores a live game on web, Android phone, or iPhone, the scoreboard SHALL show an operator role indicator, mark `guest` competitors with a Guest badge, and offer a local **Swap sides** control that flips left and right player cards without mutating server state. Other viewers observing an operator-scored game SHALL see who is operating the match.

#### Scenario: Operator scores a match with a guest on web or phone

- **WHEN** an operator opens an in-progress game they are scoring between a registered player and a guest
- **THEN** the scoreboard identifies that the viewer is operating the match, marks the guest competitor with a Guest badge, offers equal-weight point scoring for both competitors, omits two-watch scoring controls, and provides a local Swap sides control

#### Scenario: Operator flips table sides locally

- **WHEN** an operator activates Swap sides on web, Android phone, or iPhone
- **THEN** the left and right player cards swap positions on that device immediately without sending a server mutation
- **AND** awarding a point on either swapped card credits the player displayed on that card

#### Scenario: Another viewer observes an operator-scored match

- **WHEN** a playing participant or spectator opens a live game currently scored by an operator
- **THEN** the scoreboard shows that the named operator is scoring the game

### Requirement: Restrict visibility of a competition game

Uchiva SHALL let an approved viewer read a live or saved game if they are the Uchiva owner, a playing competitor, or the current game organizer. Other approved viewers SHALL qualify only if the game has at least one registered competitor and they have a currently accepted direct friendship with every registered competitor. Pending requests, indirect friendships, and competition roster roles alone SHALL grant no game access.

#### Scenario: An unrelated or partly connected viewer opens a game

- **WHEN** a spectator opens a game between two registered competitors and has an accepted friendship with at most one of them
- **THEN** the game is absent from that viewer's lists and direct requests return the same unavailable result as for a missing game
- **AND** a pending request to either competitor does not change that result

#### Scenario: A spectator befriends both competitors

- **WHEN** the final required friend request is accepted
- **THEN** the spectator can open both live and saved games between those competitors on their next refresh
- **AND** the friendship grants no scoring or management action

#### Scenario: Non-friends play or score a game together

- **WHEN** two registered competitors who are not friends play a game organized by another registered user
- **THEN** the competitors and the current game organizer can open the game, including its saved result
- **AND** a former game organizer who hands off scoring loses that role's access unless another eligibility condition applies

#### Scenario: One or both competitors are guests

- **WHEN** a spectator is an accepted friend of the only registered competitor in a game against a guest
- **THEN** they can view that game
- **AND** a game played by two guests is visible only to its current game organizer and the approved Uchiva owner

#### Scenario: The Uchiva owner reviews games

- **WHEN** the approved Uchiva owner browses competitions or opens a game link on web, Android phone, or iPhone/iPad
- **THEN** they can see every saved and live game regardless of friendship or roster membership
- **AND** playing, scoring, and competition management actions still require their existing permissions

### Requirement: Filter competition reads for each viewer

Competition lists and detail SHALL expose a competition only to the Uchiva owner, its organizer, its registered roster members, or a viewer who can see at least one of its games. All returned game entries, scoreboard snapshots, and related game links SHALL satisfy the game visibility rule. Direct reads of hidden competitions and games SHALL return the same result as missing resources.

#### Scenario: A visible competition has a mixture of games

- **WHEN** a roster member opens an open or ended competition containing their own game, a game between two accepted friends, and a game they cannot view
- **THEN** they see the first two games and no entry or link for the hidden game
- **AND** an administrator opening the same competition sees all three

#### Scenario: A game links to a hidden game

- **WHEN** a viewer can see a game whose source or successor rematch is hidden from them
- **THEN** the response omits the hidden game's identifier and the client does not link to or follow it

#### Scenario: A client opens a saved link after losing access

- **WHEN** a previously authorized viewer refreshes a hidden competition or game on web, Android phone, or iPhone/iPad
- **THEN** the app shows an unavailable state and stops displaying the previous details for that selection

### Requirement: Authorize live updates and game actions for the viewer

Uchiva SHALL authorize live competition subscriptions and game-specific responses for the current viewer. A change that affects only hidden game data SHALL send no update to an unauthorized viewer. Game-specific actions SHALL require visibility as well as their existing action permissions. Responses to permitted competition actions SHALL contain only visible games.

#### Scenario: A hidden game changes in a visible competition

- **WHEN** a point or rematch is saved only for a game hidden from a subscriber
- **THEN** live updates do not identify the game or announce its change to that subscriber
- **AND** visible game changes still arrive on a healthy live connection without waiting for a fallback poll

#### Scenario: A live viewer loses access

- **WHEN** a subscriber loses access to a game or the competition
- **THEN** the service stops notifying them about inaccessible changes and lets the client reconcile its display without revealing hidden game data
- **AND** a subsequent attempt to subscribe to a hidden competition gets the missing-resource response

#### Scenario: A viewer attempts to act on a hidden game

- **WHEN** a caller targets a hidden game in a scoring, takeover, correction, abandon, dismissal, or rematch request
- **THEN** the server returns the same result as for a missing game without changing it

#### Scenario: A competition organizer ends a competition

- **WHEN** a competition organizer ends a competition containing games they cannot see
- **THEN** all in-progress games are closed under the existing rules and the response exposes only games the organizer can view

### Requirement: Provide compact open-competition rosters for watch match setup

The backend SHALL expose an authenticated `GET /api/competitions/watch-setup` route returning open competitions where the caller is a roster `player` or `operator`, ordered by recent activity. Each entry SHALL include competition metadata, default target, last opponent ID, and each eligible opponent's role, win count, active-game busy state, and privacy-preserving `twoWatchEligible` flag.

#### Scenario: Roster member queries open competitions for watch setup

- **WHEN** an approved player on the roster of an open competition calls `GET /api/competitions/watch-setup`
- **THEN** the backend returns that open competition with all other roster members (`player`, `operator`, and `guest`), their win counts in that competition, whether each member currently has an in-progress game, and `twoWatchEligible`
- **AND** ended competitions and competitions where the caller is not on the roster are omitted

#### Scenario: Opponent is a guest or lacks recent watch readiness

- **WHEN** a roster member is a `guest` or either player lacks recent compatible watch readiness
- **THEN** `twoWatchEligible` is `false` for that opponent and no device metadata is returned

### Requirement: Support idempotent game creation and compact scoreboard projection

`POST /api/competitions/:id/games` SHALL accept an optional UUIDv4 `actionId` and optional `?view=scoreboard` query parameter. Retrying the same `actionId` by the same actor with matching payload SHALL return the existing game, while conflicting reuse SHALL return `409`. When `?view=scoreboard` is set, the response SHALL return the compact watch scoreboard projection.

#### Scenario: Retried game creation returns the original game

- **WHEN** a client submits `POST /api/competitions/:id/games` with an `actionId` and later retries the identical request with the same `actionId`
- **THEN** the backend returns the original created game without inserting a duplicate row, invitation, or competition revision

#### Scenario: Conflicting action ID reuse is rejected

- **WHEN** a caller submits an existing `actionId` with a different opponent, target, or scoring mode
- **THEN** the backend rejects the request with `409` and preserves the original game
