# Spec Delta

## ADDED Requirements

### Requirement: Join or leave an open competition as an operator

Any approved registered player viewing an open competition who is not already on its roster SHALL be able to join the competition roster in the `operator` role from web, Android phone, or iPhone. An operator on an open competition roster who is not currently scoring an in-progress game in that competition SHALL be able to leave the operator role. Joining or leaving SHALL commit with a new competition revision.

#### Scenario: A registered viewer joins an open competition as an operator

- **WHEN** an approved registered player who is not on an open competition's roster selects Join as operator
- **THEN** the backend adds that player to the roster with role `operator`, advances the competition revision, and updates the roster across clients
- **AND** the new operator can start games between competitors and take over single-scorer live games in that competition

#### Scenario: A member already on the roster attempts to join as operator

- **WHEN** a player already on the competition roster as a `player` or `operator` submits a join-as-operator request
- **THEN** the backend rejects the request without duplicating or altering their roster role

#### Scenario: An operator attempts to leave while scoring a live game

- **WHEN** an operator who is currently the active scorer of an in-progress game in that competition tries to leave the operator role
- **THEN** the backend rejects the request until the game ends or another eligible scorer takes over

#### Scenario: A viewer tries to join an ended competition as operator

- **WHEN** a registered viewer submits a join-as-operator request for an ended competition
- **THEN** the backend rejects the request and preserves the ended roster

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

A registered player SHALL be able to create an open `free-form` competition with at least two distinct competitors (`player` or competition-scoped `guest`) and zero or more registered `operator` members. The creator SHALL be its organizer and join as `player` (default) or `operator`. Competition reads SHALL include each roster member's role across web, Android phone, and iPhone.

#### Scenario: Open a competition for a group

- **WHEN** a registered player creates a competition with three distinct registered players
- **THEN** the system saves the roster, organizer, and `free-form` type and makes the open competition visible on both clients

#### Scenario: Open a competition with players, guests, and an operator

- **WHEN** a registered player creates a competition as an `operator` with one registered `player` and one `guest` (or two `guest`s)
- **THEN** the system saves the roster roles, organizer, and `free-form` type and makes the open competition visible across clients

#### Scenario: Open a competition with legacy registered-only input

- **WHEN** a client submits only `playerIds` containing at least two distinct approved registered players
- **THEN** the backend creates the competition with every submitted member assigned role `player`

#### Scenario: Roster is invalid

- **WHEN** a request contains fewer than two competitors (`player` plus `guest`), duplicates a registered player across roles, references an unknown or unapproved player, omits the organizer, or includes a blank or duplicate guest name
- **THEN** the backend rejects the request without creating a competition

#### Scenario: Caller has no registered profile

- **WHEN** an anonymous or unregistered caller requests competition data or tries to create a competition or game
- **THEN** the backend denies access

### Requirement: Add a game to an open competition

A roster `player` SHALL be able to start their own game against a distinct roster competitor (`player` or `guest`) to 11 or 21. A roster `operator` SHALL be able to start a game between any two distinct roster competitors (`player` or `guest`) to 11 or 21. Operators SHALL NOT be selected as competitors. The starter SHALL be the game organizer, and clients SHALL open the new 0–0 scoreboard on success.

#### Scenario: A roster member starts their own game

- **WHEN** a roster member selects themselves and an eligible opponent and a valid target in an open competition
- **THEN** the backend adds the game without changing other games in the competition

#### Scenario: A roster player starts a game against a guest

- **WHEN** a roster `player` selects themselves and a roster `guest` with a valid target in an open competition
- **THEN** the backend adds the game in `single`-scorer mode with the registered player as organizer and opens the scoreboard at 0–0

#### Scenario: A roster operator starts a game for two competitors

- **WHEN** a roster `operator` selects two distinct competitors (registered players, guests, or one of each) and a valid target in an open competition
- **THEN** the backend adds the game in `single`-scorer mode with the operator as game organizer without changing other games in the competition

#### Scenario: A registered player creates a game for two others

- **WHEN** a signed-in roster `player` (not an `operator`) submits a game for two other roster members
- **THEN** the backend rejects the request and creates no game or invitation

#### Scenario: Game setup is invalid

- **WHEN** a caller selects an `operator` as a competitor, supplies a duplicate competitor or a member outside the roster, lacks `operator` role while absent from the pairing, or supplies a target other than 11 or 21
- **THEN** the backend rejects the request without creating a game

#### Scenario: Creation succeeds from competition detail

- **WHEN** a player or operator creates a game in web, Android phone, or iPhone
- **THEN** the app opens that game's scoreboard at 0–0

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

Competition creation forms on web, Android phone, and iPhone SHALL include the organizer automatically with a selectable role (`Player` default or `Operator`), let the organizer assign other registered users as `Player` or `Operator`, and allow adding or removing `Guest` competitors by name. With at least two competitors selected, the form SHALL show a suggestion button combining the competitor matchup and local date.

#### Scenario: Create a competition with one opponent

- **WHEN** a signed-in player selects one other eligible player and submits a valid name
- **THEN** the competition opens with both players in the roster and retains the signed-in player as organizer

#### Scenario: Create a competition as operator for two guests

- **WHEN** a signed-in organizer switches their own role to `Operator`, adds two distinct guest names, and submits a valid competition name
- **THEN** the competition opens with both guests as competitors and the signed-in user as organizer and `operator`

#### Scenario: Create a competition with one guest opponent

- **WHEN** a signed-in organizer keeps their role as `Player`, adds one guest name, and submits a valid competition name
- **THEN** the competition opens with the organizer as `player` and the guest as `guest`

#### Scenario: Select a name suggestion

- **WHEN** the organizer applies the combined suggestion and edits it
- **THEN** the form uses the edited name when submitted

#### Scenario: Change the roster before applying the suggestion

- **WHEN** the organizer adds or removes competitors (registered players or guests) or toggles a member to `Operator`
- **THEN** the button shows the two-competitor matchup and date or the larger competitor summary and date, excluding operators, and disappears below two competitors
- **AND** the app keeps the existing name field value until the organizer applies the suggestion

#### Scenario: Return from the newly created competition

- **WHEN** creation succeeds on either client
- **THEN** the client opens the saved competition and provides a compact Back to competitions control with an accessible label

### Requirement: Set up a game from the competition roster

Web, Android phone, and iPhone apps SHALL show Start a game in open competitions to roster `player`s and `operator`s, listing only competitors (`player` and `guest`) and marking guests with a Guest badge. A `player` SHALL be fixed as one competitor; an `operator` SHALL see an operating indicator and choose two distinct competitors (or the preselected pair when only two competitors exist).

#### Scenario: Start a game with exactly two roster members

- **WHEN** a roster member opens an open competition with exactly two competitors
- **THEN** the app shows that pair and starts its game without asking the caller to choose either player

#### Scenario: Start a game with more than two roster members

- **WHEN** a roster `player` opens an open competition with more than two competitors
- **THEN** the app shows the signed-in member and requires selection of an eligible opponent (`player` or `guest`) before starting a game

#### Scenario: Operator starts a game with more than two competitors

- **WHEN** a roster `operator` opens Start a game in an open competition with three competitors (including guests)
- **THEN** the app lets the operator choose Player A and Player B from the competitors, locks scoring to operator single-scorer mode, and opens the new scoreboard on submit

#### Scenario: Player starts a game with a guest in a two-competitor roster

- **WHEN** a roster `player` opens Start a game in an open competition whose only competitors are themselves and one guest
- **THEN** the app preselects the pair, shows the Guest badge, locks scoring to One scorer, and starts the game after choosing a point target

### Requirement: Show competition wins on the roster

Web, Android phone, and iPhone competition detail SHALL show each competitor (`player` and `guest`) with their total game wins in that competition, including zero, and mark guests with a Guest badge. Roster `operator`s SHALL be shown with an Operator badge and no win total. Each saved finished game SHALL count once for its winner, including finished rematches.

#### Scenario: View a roster with mixed game results

- **WHEN** a player opens a competition with a finished game, a finished rematch, an active game, and an abandoned game
- **THEN** each finished game contributes one win to its saved winner, active and abandoned games contribute zero, and players with no wins display zero
- **AND** the same totals appear when the competition is ended and reopened for viewing

#### Scenario: View a roster containing players, guests, and operators

- **WHEN** a viewer opens a competition whose roster has registered players, guests, and an operator
- **THEN** players and guests display their competition win totals (including zero), guests show a Guest badge, and operators appear with an Operator badge and no win total

#### Scenario: Undo or redo a winning point

- **WHEN** the organizer undoes a winning point and later redoes it
- **THEN** the roster removes and restores that game's win as the updated saved results arrive

#### Scenario: View another competition

- **WHEN** a roster member also won games in a different competition
- **THEN** those games are excluded from the displayed total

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

In a one-scorer game in progress in an open competition, any registered playing participant or any roster `operator` SHALL be able to become the game's scorer from web, phone, or paired watch. The change SHALL save atomically with a new competition revision, preserve the score, and notify the actual former scorer. Only one registered user SHALL be the active scorer at a time.

#### Scenario: The wearer did not create the game

- **WHEN** the opponent created a one-scorer game from the web and the wearer chooses Score from this watch
- **THEN** the wearer becomes the organizer, the watch enables gesture scoring, and the former organizer's controls become read-only

#### Scenario: The former organizer is notified

- **WHEN** a participant or operator takes over scoring in a one-scorer game
- **THEN** the former organizer's open views show who is now scoring, and each of their devices with switch-hands alerts enabled receives one notification

#### Scenario: An operator takes over scoring from a player

- **WHEN** a registered player started a single-scorer game against a guest and a roster `operator` chooses Take over scoring
- **THEN** the operator becomes the active scorer, the former player's scoring controls become read-only, and the former player receives the takeover notification if alerts are enabled

#### Scenario: A registered player takes over scoring from an operator

- **WHEN** an operator is scoring a live game between two registered players and one of the playing participants selects Take over scoring or Score from this watch
- **THEN** that participant becomes the active scorer, the operator's controls become read-only, and the operator receives the takeover notification if alerts are enabled

#### Scenario: Points in flight from the former organizer

- **WHEN** the former organizer's unconfirmed point arrives after the takeover
- **THEN** the backend rejects it and that client rolls it back

#### Scenario: Ended or finished game

- **WHEN** a participant or operator tries to take over a finished, abandoned or ended game
- **THEN** the backend rejects the request and keeps the organizer

#### Scenario: The game uses two watches

- **WHEN** a participant or operator attempts to take over the organizer role while the game is in two-watch mode
- **THEN** the system rejects the request and the game keeps its organizer and mode

#### Scenario: Non-roster viewer attempts takeover

- **WHEN** a registered viewer who is neither a playing participant nor a roster `operator` requests scoring takeover
- **THEN** the backend rejects the request and preserves the current scorer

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

### Requirement: Select a game scoring mode

Game setup on web, Android phone, and iPhone SHALL offer **One scorer** or **Each player scores their own points** only when both competitors are registered `player`s and the starter is one of them. When either competitor is a `guest` or the starter is an `operator`, setup SHALL skip watch readiness and lock the game to **One scorer**, and the backend SHALL reject `two-watch` creation.

#### Scenario: Both players have recent watch readiness

- **WHEN** game setup identifies two registered players whose signed-in phones have recently confirmed compatible paired watches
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

#### Scenario: Operator or guest game attempts two-watch mode

- **WHEN** a client submits `scoringMode: "two-watch"` for a game created by an `operator` or involving a `guest` competitor
- **THEN** the backend rejects the request without creating a game

### Requirement: Change scoring mode during a game

Only the game organizer SHALL be able to switch an in-progress game in an open competition between scoring modes, and enabling `two-watch` SHALL require two registered `player` competitors with one of them as the current organizer. A mode change SHALL keep the organizer and saved score and make prior-mode uncommitted actions ineligible.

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

#### Scenario: Operator or guest game attempts to enable two-watch mode

- **WHEN** the scorer of an operator-scored game or a game involving a `guest` requests switching to `two-watch` scoring
- **THEN** the backend rejects the request and preserves `single`-scorer mode
