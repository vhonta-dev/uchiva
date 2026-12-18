# competitions Specification

## Purpose

Let registered players organize competitions, play multiple games, and see scores and results on the web and Android phone apps.

## Requirements

### Requirement: Create and browse competitions

A registered player SHALL be able to create an open competition with at least two distinct registered players. The competition creator SHALL be its organizer. The backend SHALL assign new competitions the type `free-form`, the sole supported type, and include it on competition reads. Registered players SHALL be able to browse open and ended competitions and view their rosters, games, and saved scores on the web and Android phone apps.

#### Scenario: Open a competition for a group

- **WHEN** a registered player creates a competition with three distinct registered players
- **THEN** the system saves the roster, organizer, and `free-form` type and makes the open competition visible on both clients

#### Scenario: Roster is invalid

- **WHEN** a request contains fewer than two distinct registered players or includes duplicate or unknown players
- **THEN** the backend rejects the request without creating a competition

#### Scenario: Caller has no registered profile

- **WHEN** an anonymous or unregistered caller requests competition data or tries to create a competition or game
- **THEN** the backend denies access

### Requirement: Add a game to an open competition

A roster member SHALL be able to start their own game in an open competition by selecting a distinct roster opponent and a point target of 11 or 21. The authenticated starter SHALL be the game organizer. Each game SHALL begin at zero points for both players and have its own score and outcome. After creation succeeds, the web and Android phone apps SHALL open the new game's scoreboard.

#### Scenario: A roster member starts their own game

- **WHEN** a roster member selects themselves and an eligible opponent and a valid target in an open competition
- **THEN** the backend adds the game without changing other games in the competition

#### Scenario: A registered player creates a game for two others

- **WHEN** a signed-in player submits a game for two other roster members
- **THEN** the backend rejects the request and creates no game or invitation

#### Scenario: Game setup is invalid

- **WHEN** a caller is absent from the pairing or supplies a duplicate player, a player outside the roster, or a target other than 11 or 21
- **THEN** the backend rejects the request without creating a game

#### Scenario: Creation succeeds from competition detail

- **WHEN** a player creates a game in either app
- **THEN** the app opens that game's scoreboard at 0–0

### Requirement: Start a rematch

Only the game organizer SHALL be able to start a rematch from their finished game in an open competition, provided they are one of its players. The backend SHALL create a new game in the same competition with the same players and point target, with both scores at zero. The web, Android phone, and Wear OS apps SHALL offer Rematch only to the organizer on eligible scoreboards and open the new scoreboard on success. A source game SHALL have at most one new direct successor.

#### Scenario: Start a rematch from a finished game

- **WHEN** the game organizer who played selects Rematch from a finished game in an open competition
- **THEN** the backend creates a new game with the original players and point target, records the same organizer for the rematch, preserves the finished result, and the client opens the new scoreboard at 0–0

#### Scenario: A different player views or requests a rematch

- **WHEN** the opponent or a separate competition organizer views an eligible scoreboard or sends a rematch request directly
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

Either game participant or the competition organizer SHALL be able to confirm abandonment of an in-progress game from web or phone. Both game participants SHALL also be able to confirm abandonment from their paired watches. The system SHALL preserve its score and history, record its end time, leave it without a winner, and leave the competition and other games running.

#### Scenario: Organizer abandons one of several live games

- **WHEN** the competition organizer confirms abandonment of one of several live games
- **THEN** the selected game ends with its saved score and other games remain playable

#### Scenario: A participant abandons their game

- **WHEN** either participant confirms abandonment of a live game in an open competition
- **THEN** that game shows Abandoned with its saved score and elapsed time and other games remain playable

#### Scenario: Abandonment conflicts with scoring

- **WHEN** a winning point and an abandonment request race
- **THEN** the first terminal transition wins and subsequent requests preserve that result and end time

#### Scenario: Unauthorized caller attempts abandonment

- **WHEN** a registered player who is neither a participant nor the competition organizer requests abandonment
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

The web and Android phone competition creation forms SHALL include the signed-in organizer in the roster automatically and list other registered players in the roster picker. With at least two competitors in the roster, the form SHALL show one button with a suggestion combining the matchup or roster summary and the local date. Applying it SHALL fill an editable name field.

#### Scenario: Create a competition with one opponent

- **WHEN** a signed-in player selects one other eligible player and submits a valid name
- **THEN** the competition opens with both players in the roster and retains the signed-in player as organizer

#### Scenario: Select a name suggestion

- **WHEN** the organizer applies the combined suggestion and edits it
- **THEN** the form uses the edited name when submitted

#### Scenario: Change the roster before applying the suggestion

- **WHEN** the organizer changes the selected roster
- **THEN** the button shows the two-player matchup and date or the larger roster summary and date as applicable, and it disappears below two players
- **AND** the app keeps the existing name field value until the organizer applies the suggestion

#### Scenario: Return from the newly created competition

- **WHEN** creation succeeds on either client
- **THEN** the client opens the saved competition and provides a compact Back to competitions control with an accessible label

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

The web and Android phone apps SHALL show Add a game above the roster to roster members in open competitions. With exactly two roster members the apps SHALL show the pairing and allow starting a game after choosing a point target. With more than two roster members the apps SHALL fix the signed-in member as one player and require choosing one other roster member.

#### Scenario: Start a game with exactly two roster members

- **WHEN** a roster member opens an open competition with exactly two roster members
- **THEN** the app shows that pair above the roster and starts its game without asking the caller to choose either player

#### Scenario: Start a game with more than two roster members

- **WHEN** a roster member opens an open competition with more than two members
- **THEN** the app shows the signed-in member and requires selection of an eligible opponent before starting a game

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

The web and Android phone competition detail SHALL show each roster member's total game wins in that competition, including zero. Each saved finished game SHALL count once for its winner, including a finished rematch.

#### Scenario: View a roster with mixed game results

- **WHEN** a player opens a competition with a finished game, a finished rematch, an active game, and an abandoned game
- **THEN** each finished game contributes one win to its saved winner, active and abandoned games contribute zero, and players with no wins display zero
- **AND** the same totals appear when the competition is ended and reopened for viewing

#### Scenario: Undo or redo a winning point

- **WHEN** the organizer undoes a winning point and later redoes it
- **THEN** the roster removes and restores that game's win as the updated saved results arrive

#### Scenario: View another competition

- **WHEN** a roster member also won games in a different competition
- **THEN** those games are excluded from the displayed total

### Requirement: Dismiss a finished game for its participants

After a game has a saved winning result, its organizer SHALL be able to select **Finish** to dismiss the scoreboard for both participants. On web and Android phone, dismissal SHALL return participants viewing that game to its competition. The result SHALL stay available for review and rematch.

#### Scenario: The organizer finishes a game for both players

- **WHEN** the organizer selects **Finish** and the dismissal is saved
- **THEN** both participants' open views of that scoreboard return to the competition, including on another device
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

In a one-scorer game in progress in an open competition, a participant SHALL be able to become the game's organizer from web, phone, or paired watch. The change SHALL save atomically with a new competition revision, reach other viewers, and preserve the score. Only one participant SHALL be the organizer at a time.

#### Scenario: The wearer did not create the game

- **WHEN** the opponent created a one-scorer game from the web and the wearer chooses Score from this watch
- **THEN** the wearer becomes the organizer, the watch enables gesture scoring, and the former organizer's controls become read-only

#### Scenario: The former organizer is notified

- **WHEN** a participant takes over scoring in a one-scorer game
- **THEN** the former organizer's open views show who is now scoring, and each of their devices with switch-hands alerts enabled receives one notification

#### Scenario: Points in flight from the former organizer

- **WHEN** the former organizer's unconfirmed point arrives after the takeover
- **THEN** the backend rejects it and that client rolls it back

#### Scenario: Ended or finished game

- **WHEN** a participant tries to take over a finished, abandoned or ended game
- **THEN** the backend rejects the request and keeps the organizer

#### Scenario: The game uses two watches

- **WHEN** a participant attempts to take over the organizer role while the game is in two-watch mode
- **THEN** the system rejects the request and the game keeps its organizer and mode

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

A departing organizer SHALL be offered an optional transfer to an eligible remaining roster member. The system SHALL recheck eligibility when applying the handoff. If there is no eligible successor, it SHALL close the competition and preserve unrelated saved results that do not identify the deleted account.

#### Scenario: The organizer selects an eligible successor

- **WHEN** the departing organizer confirms deletion with a successor who is still an active roster member at handoff
- **THEN** the successor becomes the organizer, the competition remains open, and unaffected games can continue

#### Scenario: No eligible successor is available

- **WHEN** the departing organizer skips transfer or the chosen successor is no longer eligible
- **THEN** deletion proceeds and the competition closes with unrelated completed results still accessible
- **AND** any unaffected live games in that competition end through normal closure behavior

### Requirement: Score without collecting audio

Uchiva SHALL use manual scoring controls on web, Android phone, and Wear OS. The app SHALL neither request microphone access nor capture or process audio for scoring. Uchiva SHALL use visual, haptic, or platform accessibility feedback as appropriate to the device.

#### Scenario: Score with the current clients

- **WHEN** an authorized player opens a game and uses the manual point or correction controls
- **THEN** the app saves and reconciles the authorized action without requesting microphone access or generating spoken prompts

#### Scenario: Submit to a retired voice route

- **WHEN** a caller sends audio or a saved voice command to a retired scoring route
- **THEN** the service rejects the request without processing audio, writing a score, or publishing a competition revision

### Requirement: Receive live updates for saved competition changes

The web and Android phone apps SHALL refresh saved competition and game state automatically while a registered player views an open competition or its scoreboard in the foreground. Covered changes SHALL include starting a game or rematch, scoring, finishing or abandoning a game, and ending the competition. A participant viewing the source scoreboard SHALL follow a newly saved rematch of that game. Other viewers SHALL keep their selection. The apps SHALL apply only authorized, saved state.

#### Scenario: Another device saves a point or terminal result

- **WHEN** an organizer awards a point, finishes or abandons a game, or ends the competition while another signed-in device is viewing it
- **THEN** the observing web or Android phone view shows the saved score and outcome without requiring a manual refresh
- **AND** a viewer with a healthy live connection refreshes after the saved revision without waiting for a fallback poll

#### Scenario: Another device creates a game or rematch

- **WHEN** a new game or rematch is saved and another signed-in player is viewing the competition detail
- **THEN** the new game appears in the list and the saved results remain visible
- **AND** a viewer on another game's scoreboard stays on that scoreboard

#### Scenario: A participant follows a rematch

- **WHEN** the organizer starts a rematch while a participant is viewing the source scoreboard
- **THEN** the participant's client opens the scoreboard for the saved rematch, including after reconnecting if that scoreboard is still selected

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

Game setup on web, Android phone, and iPhone SHALL let the organizer choose **One scorer** or **Each player scores their own points**. The app SHALL use readiness for the selected pair to preselect a mode and save the mode shown when the organizer starts the game.

#### Scenario: Both players have recent watch readiness

- **WHEN** game setup identifies two players whose signed-in phones have recently confirmed compatible paired watches
- **THEN** the app preselects **Each player scores their own points**, including for a mixed Wear OS and Apple Watch pair

#### Scenario: Readiness is missing or stale

- **WHEN** either player's watch readiness cannot be confirmed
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

Only the game organizer SHALL be able to switch an in-progress game in an open competition between the two scoring modes. A mode change SHALL keep the organizer and saved score, publish the new scoring permissions, and make uncommitted scoring actions from the previous mode ineligible.

#### Scenario: The organizer steps in when a player drops

- **WHEN** the organizer selects **Switch to one scorer** in a live two-watch game
- **THEN** the same game continues with the organizer scoring for either player
- **AND** the organizer is told to check any rally that was still pending before continuing

#### Scenario: An earlier point or correction reaches the server late

- **WHEN** a point or correction submitted under the earlier mode reaches the backend after the switch
- **THEN** an already recorded action is acknowledged without repeating it, and an uncommitted action is rejected without changing the score
- **AND** this holds even if the organizer has since switched back to the earlier mode

#### Scenario: The other watch becomes available again

- **WHEN** a player reconnects or reports readiness while the organizer is scoring alone
- **THEN** **One scorer** stays active until the organizer explicitly switches back to two-watch scoring

#### Scenario: A mode change is ineligible

- **WHEN** someone other than the game organizer requests a mode change, or the game or competition is no longer live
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

The system SHALL allow a player to participate in at most one new in-progress game across all competitions. Starting a game, rematching or reopening a terminal game SHALL require both players to have no other in-progress game. Existing overlapping games SHALL remain accessible for resolution. The system SHALL distinguish a participation conflict from a closed competition.

#### Scenario: Concurrent games involve one player

- **WHEN** game creation or a reopening request races with another game involving either player
- **THEN** at most one new active game is saved and the rejected attempt creates no game, invitation or correction history

#### Scenario: A game ends

- **WHEN** a game finishes or is abandoned
- **THEN** its participants can start another game if they have no other active game

#### Scenario: A previously finished game is corrected

- **WHEN** undoing a terminal result would reopen a game while either player has another active game
- **THEN** the system rejects the correction and preserves the saved result

#### Scenario: Players already have overlapping live games

- **WHEN** players have multiple live games from before the restriction
- **THEN** the system exposes those games to their participants for resolution and prevents adding further overlapping games
