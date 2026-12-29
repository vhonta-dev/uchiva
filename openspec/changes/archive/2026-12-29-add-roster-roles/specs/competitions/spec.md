# Spec Delta

## ADDED Requirements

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

- **WHEN** a registered player started a single-scorer game against a guest and a roster `operator` chooses Take over scoring
- **THEN** the operator becomes the active scorer, the former player's scoring controls become read-only, and the former player receives the takeover notification if alerts are enabled

#### Scenario: A registered player takes over scoring from an operator

- **WHEN** an operator is scoring a live game between two registered players and one of the playing participants selects Take over scoring or Score from this watch
- **THEN** that participant becomes the active scorer, the operator's controls become read-only, and the operator receives the takeover notification if alerts are enabled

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

### Requirement: Receive live updates for saved competition changes

Web, Android phone, and iPhone apps SHALL refresh saved competition state automatically while viewing an open competition or scoreboard in the foreground, covering roster role updates, games, rematches, scores, finishes, abandonments, and closure. Registered participants and the game's `operator` viewing a source scoreboard SHALL follow a newly saved rematch; other viewers SHALL keep their selection.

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
