# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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
