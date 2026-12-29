# watch-game-scoreboard Specification

## Purpose

Give paired players access to the exact phone-created game and its current score on their watches.

## Requirements

### Requirement: Discover and view a paired game

Wear OS SHALL offer the signed-in wearer’s active games from the server. An authorized invitation SHALL continue to offer a handoff to phone while pending. A watch viewer SHALL see both names, scores and current result.

#### Scenario: Creator receives no invitation

- **WHEN** a phone creates a game or rematch
- **THEN** its paired watch offers Resume game for the saved IDs without requiring a self-invitation

#### Scenario: Opponent opens an invitation

- **WHEN** an invited player chooses Resume game on their paired watch
- **THEN** the watch opens that game and the existing Open on phone action remains available

#### Scenario: Reconnect or switch accounts

- **WHEN** a watch reconnects or its paired phone changes accounts
- **THEN** the watch obtains a fresh authorized snapshot before resuming interaction and clears another account’s game data

### Requirement: Follow shared game dismissal on Wear OS

Wear OS SHALL let the game organizer select **Finish** for an eligible completed game and submit the action through the paired phone. A watch showing that game for either participant SHALL return to game selection after it receives the saved dismissal, including after reconnect.

#### Scenario: An organizer finishes the game from a watch

- **WHEN** the organizer selects **Finish** on a connected watch and the paired phone confirms it was saved
- **THEN** the watch returns to game selection and the same dismissal reaches the other participant's open views

#### Scenario: A watch misses the dismissal

- **WHEN** a disconnected watch reconnects with the participant's scoreboard still selected and reads a dismissal saved after the view opened
- **THEN** it returns to game selection
- **AND** opening the completed game again can still show the saved result

#### Scenario: An action cannot be confirmed

- **WHEN** the watch cannot confirm whether **Finish** was saved
- **THEN** it shows that the action is unconfirmed and reconciles with the paired phone before navigating on the organizer's behalf

### Requirement: Keep the live watch scoreboard ready

While a live game the wearer can score or follow is selected, Wear OS SHALL keep the screen on and interactive and SHALL accept the first touch as input. On Wear OS 6, the watch SHALL keep the game as an Ongoing Activity, so waking the watch returns to it. The screen SHALL follow normal timeouts again when the game ends, the player leaves the game, or the app closes.

#### Scenario: Wrist lowered between rallies

- **WHEN** the watch accepts taps for scoring and the scorer lowers their wrist for a rally, then taps the watch without raising the wrist far
- **THEN** the tap records a point and does not only wake the screen

#### Scenario: Watch screen turned off by the system

- **WHEN** the system dims the screen during a live game, for example after a palm cover, and the player taps the watch
- **THEN** that tap only wakes the screen, silently and without a point, and the watch shows the same game and its queued points without asking the player to reopen it

#### Scenario: Game ends

- **WHEN** the confirmed game result arrives or the player returns to game selection
- **THEN** the watch stops keeping the screen on and ends the Ongoing Activity

#### Scenario: Leave a live game on purpose

- **WHEN** the player presses the watch's back button on the first page or chooses Games on the management page
- **THEN** the watch returns to game selection, and unconfirmed points keep sending in the background

### Requirement: Confirm watch scoring by touch

Wear OS SHALL confirm each scoring outcome with a vibration pattern the player can recognize without looking: one short pulse for the wearer's point, two short pulses for the opponent's point, and a rapid rattle when the server rejects a queued point and the watch rolls it back. Each pattern SHALL be distinct from the switch-hands vibration.

#### Scenario: Two quick points

- **WHEN** the scorer in a one-scorer game taps for one rally and swipes for the next
- **THEN** the watch plays one short pulse, then two short pulses

#### Scenario: A queued point is rejected

- **WHEN** the server rejects a queued point, for example because another device finished the game
- **THEN** the watch removes that point and every later queued point for the game, plays the rattle, shows the confirmed score and states why on the management page

#### Scenario: Watch without amplitude control

- **WHEN** the watch vibrator cannot vary amplitude
- **THEN** each pattern still differs by the number and length of pulses

### Requirement: Ignore accidental watch input

Wear OS SHALL record a point only for a clear gesture. After each recorded point, it SHALL ignore point-awarding gestures for one second. It SHALL ignore touches that move too far to be a tap but do not form a swipe, vertical and diagonal drags, multi-finger touches and palm-sized contacts for point scoring. A hold SHALL never record a point. It SHALL stop accepting points once the displayed score finishes the game.

#### Scenario: Double tap by mistake

- **WHEN** the scorer taps twice within one second on a watch that accepts taps for scoring
- **THEN** the watch records one point and plays one confirmation

#### Scenario: Sloppy gesture

- **WHEN** a touch drifts sideways beyond the tap limit but is too short or too slow for a swipe
- **THEN** no point is recorded and no confirmation plays

#### Scenario: Palm or sleeve contact

- **WHEN** a palm, sleeve or two fingers touch the screen
- **THEN** no point is recorded

#### Scenario: Game point reached locally

- **WHEN** a recorded point makes the displayed score win the game before the server confirms it
- **THEN** the watch accepts no further points for that game until the saved result arrives or the point is rolled back

### Requirement: Pair the Uchiva phone and watch installations

The Android phone and Wear OS apps SHALL use the same `dev.vhonta.uchiva` application ID and compatible signing certificates. Paired scoring SHALL work between the new installations with their existing supported Data Layer behaviors.

#### Scenario: An existing player installs Uchiva on both devices

- **WHEN** the player installs the matching Uchiva APKs on the paired phone and watch and signs in on the phone
- **THEN** the watch discovers the phone and opens the authorized saved game
- **AND** touch scoring still reaches the same saved game and the watch retains its notification and Ongoing Activity behavior

#### Scenario: Only one device has installed Uchiva

- **WHEN** the phone and watch run different application identities
- **THEN** Uchiva does not discover the other installation as its matching app or submit a score through it
- **AND** the app provides its normal unavailable-pair behavior until a matching installation is reachable

### Requirement: Offer rematch on the final-score face

Wear OS SHALL show **Rematch** beneath a confirmed winning result for the eligible game organizer, including an `operator` who scored the game. The watch SHALL submit through the paired phone and open the exact saved successor at its confirmed score. Swiping up SHALL still open the management page and its available **Finish** action.

#### Scenario: The winning point is still saving

- **WHEN** a queued point would win the game and has yet to be confirmed
- **THEN** the watch shows the displayed score while it saves and offers no Rematch action until the result is confirmed

#### Scenario: Start from the final score

- **WHEN** the organizer taps Rematch on an eligible confirmed result and creation succeeds
- **THEN** the initiating watch opens the new scoreboard immediately using its saved game reference

#### Scenario: Operator starts a rematch from Wear OS final score

- **WHEN** an operator taps Rematch on a confirmed winning result of an operated game on Wear OS
- **THEN** the watch submits the rematch through the paired phone and opens the saved successor in operator mode at 0–0

#### Scenario: Use Finish from the second page

- **WHEN** the organizer swipes up on the final-score face while Rematch is offered
- **THEN** the watch opens the management page without invoking Rematch
- **AND** the organizer can choose Finish there when eligible

#### Scenario: Confirm after a lost reply

- **WHEN** the phone disconnects before the watch learns the rematch outcome
- **THEN** the watch shows that the rematch is unconfirmed and reconciles or retries the same request on reconnect before opening the successor
- **AND** the watch never opens a game belonging to another account, source, or competition

### Requirement: Follow a saved rematch on Wear OS

A participant's watch SHALL follow a direct rematch saved after its source scoreboard was opened, including after reconnect. The watch SHALL keep a deliberately reopened result selected if the successor was already known when that view started.

#### Scenario: A participant follows an open source scoreboard

- **WHEN** an organizer on any client starts a rematch while either participant's watch is showing the source
- **THEN** the watch opens the saved successor and reconciles its current score and permissions

#### Scenario: A participant reviews the original result

- **WHEN** a participant deliberately opens a finished source game after a rematch already exists
- **THEN** the watch shows the original result and offers no second direct Rematch

### Requirement: Operate the manual watch scoreboard

Wear OS SHALL make the whole first page of a live game one scoring surface for an eligible scorer. In one-scorer mode, a tap anywhere SHALL award a point to the wearer and a right-to-left horizontal swipe SHALL award a point to the opponent. Both names and scores SHALL stay visible, and the page SHALL show no aiming targets. Undo, Redo and Finish SHALL stay on the second page. The watch SHALL reconcile saved changes from every client and give other viewers read-only scores.

#### Scenario: Swipe between points and game actions

- **WHEN** either player opens a game on a round watch
- **THEN** the first page shows the wearer's name and score on the left and the opponent's on the right
- **AND** swiping up opens the available management actions, game result and connection status on the second page, and swiping down returns to the points

#### Scenario: Score without looking

- **WHEN** the one-scorer mode is active and the scorer taps anywhere on the first page, then swipes right to left anywhere on it
- **THEN** the wearer's score increases by one, then the opponent's increases by one, each as soon as the gesture ends

#### Scenario: Swipe in the wrong direction

- **WHEN** the scorer swipes left to right on the first page of a live game
- **THEN** no point is recorded, no confirmation plays, and the watch stays on the game

#### Scenario: Award and correct

- **WHEN** the scorer records a point, the point is saved, and the scorer swipes up and taps Undo
- **THEN** the latest saved point is removed once on watch, phone and web, and Finish remains on the management page

#### Scenario: Phone unreachable or result uncertain

- **WHEN** the paired phone disconnects while a point in a one-scorer game is unconfirmed
- **THEN** the watch shows how many points are waiting, keeps accepting scoring gestures while the queue has room and the game is live, and reconciles the queued points in order when the phone reconnects

#### Scenario: Return from the management page

- **WHEN** the management page stays open without input for 8 seconds during a live game outside deliberate gesture selection or confirmation
- **THEN** the watch returns to the first page so the next eligible scoring gesture reaches the points page

#### Scenario: Read-only viewer

- **WHEN** a participant who does not score a one-scorer game opens it
- **THEN** the score refreshes, gestures on the first page do nothing, and the management page offers Score from this watch for a game in progress

### Requirement: Provide switch-hands feedback on the watch

At each switch-hands boundary in a live game, Wear OS SHALL play a vibration distinct from point haptics and pulse the scoreboard edge for about three seconds. The scorer's watch SHALL cue on recording the point, and other watches SHALL cue on receiving the saved score. Each boundary SHALL cue once per open view.

#### Scenario: The scorer records a boundary point

- **WHEN** the scorer records the point that makes a game to 11 reach 1–1 while the phone is still saving earlier points
- **THEN** the watch plays the point haptic, then the switch-hands vibration, without waiting for the save

#### Scenario: Either participant crosses a boundary

- **WHEN** a game to 11 reaches 1–1 or a game to 21 reaches 3–2 in the saved state while a read-only watch follows the game
- **THEN** that watch plays the switch-hands vibration and pulses the edge without obscuring the score

#### Scenario: The same boundary is seen again

- **WHEN** a read is repeated, a point is undone and restored, a queued point is confirmed, or a reconnect returns the score already reached
- **THEN** the watch does not repeat the cue for that boundary

#### Scenario: A boundary point is rolled back

- **WHEN** the server rejects a queued point after its switch-hands cue played
- **THEN** the watch plays the rollback haptic, shows the confirmed score, and cues again only if a later point reaches a boundary

#### Scenario: The watch opens a saved score or the game ends

- **WHEN** the watch first opens a game, catches up after losing its connection, or reads a finished game
- **THEN** it shows the saved score without an old cue and clears any active reminder when the game ends

#### Scenario: The watch reaches a boundary without media audio

- **WHEN** the boundary is reached with watch media volume muted
- **THEN** the watch plays the full switch-hands vibration and visual cue

#### Scenario: Animation is disabled

- **WHEN** the boundary is reached while the system has disabled animations
- **THEN** the watch shows a steady highlight for the same duration and exposes the switch-hands cue to assistive technology

### Requirement: Show the confirmed state of the selected Wear game

Wear OS SHALL open the selected game from an authorized snapshot for that game. While points recorded on the watch are unconfirmed, the watch SHALL show the latest confirmed snapshot with those points applied in order. Older snapshots SHALL never roll back a confirmed score, result, correction target or dismissal.

#### Scenario: Open a saved game

- **WHEN** a player opens a game on a connected watch
- **THEN** the scoreboard shows the selected game's saved score and available actions without waiting for the next scheduled refresh

#### Scenario: A point from this watch is confirmed

- **WHEN** the organizer's watch receives the confirmed game state for a point recorded on that watch
- **THEN** the score and available actions update without waiting for another read or live notification

#### Scenario: A point is confirmed

- **WHEN** the watch receives the confirmed game state for the oldest unconfirmed point
- **THEN** it removes that point from its queue, shows the confirmed state with any remaining unconfirmed points applied, and does not change the displayed score a second time

#### Scenario: A write response is lost

- **WHEN** the watch cannot confirm a queued point
- **THEN** it keeps the point queued with its original action identity, resends it in order when the phone is reachable, and never adds the same point twice

#### Scenario: A response arrives after the scope changes

- **WHEN** a reply refers to a previous account, a different selected game or an older saved revision
- **THEN** the watch discards it and keeps the current view

### Requirement: Use one continuous scoring surface on Wear OS

Wear OS SHALL present the two players on one continuous Uchiva navy scoreboard. The whole face SHALL accept eligible scoring gestures. The management page SHALL label the available game actions and show the result and connection status.

#### Scenario: Open a game on a round watch

- **WHEN** a player opens a game on Wear OS
- **THEN** the scoreboard shows the wearer on the left and the opponent on the right
- **AND** swiping up opens the management page and swiping down returns to the points

#### Scenario: Touch either row or the surrounding face

- **WHEN** a single scorer taps either row or the space around it, then swipes right to left after the point lockout
- **THEN** the tap adds a point for the wearer and the swipe adds a point for the opponent

### Requirement: Undo the last rally with a hold

On the live watch face, the scorer SHALL be able to hold one finger still and release to undo the latest eligible rally point. The hold SHALL never undo abandonment, finish the game, or award a point. The watch SHALL give distinct feedback when the undo succeeds and keep the labeled Undo and Redo actions on the management page.

#### Scenario: Undo a saved point

- **WHEN** the scorer holds and releases on the live face while the latest point is saved and eligible
- **THEN** the watch submits a correction for that exact point, and the saved score updates on watch, phone and web

#### Scenario: Undo a point that is still local

- **WHEN** the scorer holds and releases and the latest displayed point has never been sent to the phone
- **THEN** the watch durably removes just that point and immediately updates the displayed score

#### Scenario: Resolve an uncertain save

- **WHEN** the selected point has been sent and its outcome is still uncertain
- **THEN** the watch shows that the point is still being checked and reconciles the original point before attempting a correction
- **AND** if the point fails to save or a different action supersedes it, the watch never applies the hold to a different point

#### Scenario: Reject incidental or read-only input

- **WHEN** a spectator holds the face, or a scorer's contact becomes a drag, a multi-finger touch, a palm cover, or is canceled during ambient or pager transition
- **THEN** the watch records no point or undo from that contact

### Requirement: Discover an authorized game on Apple Watch

The Apple Watch app SHALL use the paired iPhone's registered player to offer that player’s server-confirmed active games, their eligible invitation handoff, and games with waiting score actions. The watch SHALL show how to connect or sign in when it lacks a ready phone session.

#### Scenario: The wearer started the game

- **WHEN** a signed-in iPhone player starts a game for themselves and opens the paired watch app
- **THEN** the watch offers the saved game without requiring an invitation for the creator

#### Scenario: Recover a selected game

- **WHEN** the watch reconnects or reopens with a saved game selection for the current player
- **THEN** it reloads that exact game and its current permissions or explains why it is unavailable

### Requirement: Use one accessible Apple Watch scoring surface

Apple Watch SHALL stack full-width player cards on one continuous live face, with the wearer above the opponent and serve pips identifying the active server. In one-scorer mode when the wearer is playing, a tap anywhere SHALL score for the wearer and a right-to-left swipe SHALL score for the opponent. Vertical paging SHALL move between score and management, and scores, serve state, and actions SHALL be VoiceOver-accessible.

#### Scenario: Score without aiming at a row

- **WHEN** the playing single scorer taps either card or its surrounding space, then swipes right to left after the point lockout
- **THEN** the watch awards one point to the wearer and one to the opponent, with distinct tactile confirmation

#### Scenario: Reject accidental input

- **WHEN** the user double-taps within one second, swipes left to right, drags diagonally, or makes a canceled, incidental, or multi-finger contact
- **THEN** the watch accepts only a clearly eligible scoring gesture and ignores the remaining contact for scoring and undo

#### Scenario: Manage a live game

- **WHEN** a player swipes up from the score
- **THEN** the watch presents labeled eligible actions and connection status, including Undo and Redo when available
- **AND** during a live game it returns to the score after eight seconds without interaction when accessibility interaction is inactive and no deliberate selection or confirmation is open

#### Scenario: View as a non-scorer

- **WHEN** the player opens a game they can view but cannot currently score
- **THEN** taps and scoring swipes are ignored and the management page offers one-scorer takeover only to an eligible scorer

### Requirement: Undo the exact last rally on Apple Watch

An eligible scorer SHALL be able to hold one finger still and release on the live face to undo only the last eligible rally point. The gesture SHALL be distinct from scoring and game management and shall give recognizable feedback when it succeeds.

#### Scenario: Undo a saved or never-sent point

- **WHEN** the scorer holds and releases on the live face with an eligible point displayed
- **THEN** the watch removes that exact point locally if it has never sent it, or requests a correction for that exact saved point

#### Scenario: The point may already have saved

- **WHEN** the user tries to undo a point whose delivery outcome is uncertain
- **THEN** the watch shows that it is checking the point and settles that attempt before applying any eligible correction
- **AND** if the point fails to save or a newer action makes it ineligible, the watch explains that undo could not be applied

### Requirement: Keep Apple Watch scoring during a temporary disconnect

Apple Watch SHALL show each eligible point immediately after recording it locally and indicate how many points are waiting. It SHALL retain pending points for the same player and game across restarts. On reconnection it SHALL reconcile them in order through the paired iPhone and reflect the server's outcome.

#### Scenario: Reconnect after a saved reply is lost

- **WHEN** the server saves a point but the watch loses its confirmation and reconnects
- **THEN** the watch confirms that original action exactly once and the watch, iPhone, and other authorized clients agree on the saved score

#### Scenario: A queue fills or the displayed score reaches a win

- **WHEN** 40 points are waiting in a one-scorer game or a pending point takes the displayed game to a win
- **THEN** the watch pauses point input and explains that it is waiting for saves
- **AND** an eligible live game can accept points again after reconciliation frees space or rolls back the projected win

#### Scenario: Scoring permission or game eligibility changes

- **WHEN** the server rejects an unconfirmed action after takeover, game closure, or scope loss
- **THEN** the watch removes the rejected projection, gives rollback or unavailable feedback, and shows the latest authorized state
- **AND** queued work cannot change a different game or be attributed to a different player

### Requirement: Show serve and switch-hands cues on Apple Watch

The watch SHALL indicate the next server from the displayed score when the saved first server is known. A newly reached switch-hands boundary in a live game SHALL produce a visually and tactually distinct cue. Visual feedback SHALL remain understandable with Reduce Motion enabled.

#### Scenario: A point changes serve or crosses a boundary

- **WHEN** an eligible local point or newer saved score reaches a serve change or switch-hands boundary
- **THEN** the next-server indicator follows the existing service rules and the watch cues a newly reached switch-hands boundary once
- **AND** confirming a locally cued point does not replay the same cue

#### Scenario: The point is rolled back or the game ends

- **WHEN** a correction rolls back the boundary point or the game reaches a terminal state
- **THEN** the watch clears the stale cue and derives the serve indicator from the resulting live state, hiding it on a terminal or unknown assignment

### Requirement: Recover the Apple Watch scoreboard after wrist-down

Apple Watch SHALL preserve the selected live scoreboard across wrist-down or temporary suspension. While dimmed (`isLuminanceReduced`) or inactive in Always On mode, the watch SHALL continue receiving and silently applying pushed snapshots from the paired iPhone without playing haptics or accepting scoring input. When active again, it SHALL immediately show the current score, reconcile missed updates, and avoid firing stale two-watch claims during initial wake reconciliation.

#### Scenario: Return between rallies

- **WHEN** the wearer raises their wrist or reopens the app after the display dimmed or slept
- **THEN** the watch restores the same game and accepts the first eligible gesture when interactive
- **AND** missed remote changes are reconciled on the next available connection

#### Scenario: Opponent scores while the wearer's wrist is lowered

- **WHEN** the wearer lowers their wrist on Apple Watch (Always On dimmed state) and the opponent saves a point while the paired iPhone receives live updates
- **THEN** the paired iPhone pushes the updated compact snapshot to the watch
- **AND** the watch updates its displayed dimmed score and confirmed history version silently without haptic feedback
- **AND** raising the wrist immediately shows the opponent's point so the wearer's next tap submits against the current revision

#### Scenario: Return after phone suspension or temporary disconnect

- **WHEN** the wearer raises their wrist after the iPhone was temporarily suspended or disconnected and missed remote updates
- **THEN** the watch shows a brief syncing indicator while reconciling the latest snapshot
- **AND** if a two-watch wearer taps during that brief wake reconciliation, the watch waits for the wake snapshot (up to a short bounded timeout): applying the tap immediately if the confirmed score is unchanged, or updating to the newer remote score without firing a doomed stale claim if the opponent already scored

#### Scenario: Dimmed face rejects accidental input

- **WHEN** the Apple Watch display is dimmed (`isLuminanceReduced`) during a live game and receives a pushed snapshot or touch
- **THEN** the watch ignores all scoring and undo gestures until active and un-dimmed

### Requirement: Finish or follow a rematch on Apple Watch

Apple Watch SHALL offer Rematch beneath an eligible confirmed winning result and Finish on the management page when authorized, including for an `operator` who scored the game. Registered playing participants and the game's `operator` viewing the source game SHALL follow a direct successor or dismissal saved after they opened it. A deliberately reopened historical result SHALL keep its own identity.

#### Scenario: Rematch after a lost reply

- **WHEN** an organizer requests a rematch and reconnects after losing the reply
- **THEN** the watch reconciles that same request and opens only the confirmed direct successor at its current saved score

#### Scenario: Operator finishes or rematches from Apple Watch

- **WHEN** an operator taps Rematch on the final-score face or Finish on the management page of an eligible completed game on Apple Watch
- **THEN** the watch submits the action through the paired iPhone and either opens the saved successor in operator mode or returns to game offers upon confirmed dismissal

#### Scenario: Another client finishes or rematches

- **WHEN** another device saves a dismissal or starts a direct rematch while a participant or the game's operator is viewing the source result
- **THEN** the watch follows the confirmed dismissal or successor when it reconciles
- **AND** a spectator or a player reviewing an already known result can continue viewing that result

### Requirement: Choose how to score a point on this watch

In two-watch scoring, Wear OS and Apple Watch SHALL offer **Tap to score** and **Swipe left to score** as large selectable rows with a recognizable selected state from the management page. The selection view SHALL stay open until the user deliberately exits it. Tap SHALL be the initial choice. The selected gesture SHALL award one point to the wearer anywhere on the live face. The watch SHALL store the preference locally and expose an accessible action to score for the wearer.

#### Scenario: Players choose different gestures

- **WHEN** one player chooses Tap and the other chooses Swipe for the same two-watch game
- **THEN** a tap scores only for the tap user's own side and a right-to-left swipe scores only for the swipe user's own side
- **AND** the unused gesture awards no point and vertical page navigation and hold-to-undo remain available

#### Scenario: Reopen a game or start another

- **WHEN** a player restarts the watch app or opens another two-watch game
- **THEN** the same watch uses its saved choice without changing the other watch or syncing the setting to the phone

#### Scenario: Switch scoring mode

- **WHEN** the organizer switches the game to one scorer
- **THEN** the single scorer's watch uses tap for the wearer and swipe for the opponent
- **AND** the saved two-watch preference applies again when the wearer returns to two-watch scoring

### Requirement: Reconcile a two-watch point claim

Each watch SHALL display both scores and distinguish its own pending claim from the saved game. A watch SHALL keep at most one unresolved claim for a two-watch game and refresh the confirmed game before accepting a new claim.

#### Scenario: One claim is waiting

- **WHEN** a watch records an eligible point and has not learned whether it saved
- **THEN** it shows the pending point and an indication that it is waiting, and pauses further scoring on that watch
- **AND** a temporary disconnect or restart keeps that claim for the same signed-in player and game

#### Scenario: Both players submit a claim from the same score

- **WHEN** a competing claim is rejected because the next rally was already recorded
- **THEN** the losing watch removes its pending point, shows the confirmed score, and explains that a point was already saved
- **AND** it does not automatically award its point at the new score

#### Scenario: A watch reconnects after a mode change

- **WHEN** the watch refreshes after the organizer switches modes
- **THEN** it shows the saved score and current role
- **AND** it reconciles any claim that already saved and flags an uncommitted claim for review without applying it under the new mode

### Requirement: Correct the current rally on either watch

In two-watch scoring, the live-face hold and release SHALL undo only the wearer's own eligible point. Management SHALL offer labeled Undo and Redo for the points the current player can correct, including either player's eligible point for the organizer.

#### Scenario: Undo a local point

- **WHEN** a player holds and releases with their point still pending and never sent
- **THEN** the watch removes that point locally and updates the displayed score
- **AND** the player can use the configured gesture to enter a point again

#### Scenario: Check an uncertain point

- **WHEN** a player holds and releases after their point was sent but its outcome is unknown
- **THEN** the watch checks whether that exact point saved before requesting an undo
- **AND** if the point was rejected or is no longer the latest eligible point, the watch explains that it could not undo it

#### Scenario: Use a labeled correction

- **WHEN** a player opens management after a saved undo, a newer rally, or a mode change
- **THEN** Undo and Redo reflect the latest authorized targets and identify the affected player
- **AND** only the organizer can redo an eligible undo performed by the organizer to correct the other's point

### Requirement: Manage two-watch scoring from the watch

A watch SHALL show the saved scoring mode and available actions for the wearer. An eligible organizer SHALL be able to select **Switch to one scorer** or explicitly re-enable two-watch scoring through the paired phone.

#### Scenario: The other player's watch stops scoring

- **WHEN** the organizer requests a switch to one scorer on their watch
- **THEN** the watch waits for a confirmed result before enabling scoring for either player
- **AND** the other watch shows the updated mode and stops accepting scoring gestures when it reconciles

#### Scenario: The watch does not know whether takeover saved

- **WHEN** the paired phone disconnects before confirming the organizer's mode change
- **THEN** the watch shows the pending mode change and reconciles the saved mode before accepting scoring gestures under it

### Requirement: Discover active games from the server

Both paired watch platforms SHALL discover the signed-in wearer's authorized non-`courtside` live games via the paired phone and server, including played games and non-`courtside` operated games (`creatorId`), while excluding all `courtside` games. Operated non-`courtside` games SHALL show an **Operating** indicator and both competitor names alongside their score. Discovery SHALL prioritize active games over remembered references and historical invitations.

#### Scenario: A watch opens after a game was created elsewhere

- **WHEN** the paired phone is signed in and the wearer has an active non-`courtside` game created from web or another client
- **THEN** the watch presents Resume game even if the invitation was dismissed or the paired phone remembers an abandoned game

#### Scenario: Watch discovers only the operator's own game when a courtside game runs concurrently

- **WHEN** a playing `operator` is playing Game 1 (`single` or `two-watch`) and also created Game 2 in `courtside` mode for two other competitors
- **THEN** `GET /api/competitions/active-games` returns Game 1 and omits Game 2
- **AND** opening Wear OS or Apple Watch offers Game 1 directly without cluttering offers with Game 2

#### Scenario: Watch discovers a live non-courtside game the wearer is operating

- **WHEN** a signed-in user starts or takes over a `single`-mode game as an `operator` for two other competitors and opens their paired Wear OS or Apple Watch app
- **THEN** the watch offers that live game under an Operating badge showing both competitor names and the current score
- **AND** selecting it opens the operator watch scorecard directly

#### Scenario: Playing operator has a player game against a registered opponent or guest

- **WHEN** a roster `operator` starts their own `single` or `two-watch` game against a registered opponent or a `guest` and opens their paired watch
- **THEN** the watch offers that active game in player mode (`viewerRole: "player"`) rather than operator mode

#### Scenario: The selected game ends

- **WHEN** a selected game's saved result becomes terminal
- **THEN** the watch presents the result and an explicit path to current games
- **AND** opening game selection checks for active games without reoffering stale historical game references as active

#### Scenario: An existing account has multiple live games

- **WHEN** an account has overlapping non-`courtside` saved live games (for example, playing one `single` game and operating another `single` game)
- **THEN** the watch offers the identifiable games so the wearer can choose one and resolve the others

#### Scenario: An earlier score change is pending

- **WHEN** the watch discovers a different active game while an action for a prior game is uncertain
- **THEN** pending actions retain their original game and account identities and are reconciled independently

#### Scenario: Wearer has a player game against a guest

- **WHEN** a signed-in player starts a `single` game against a `guest` competitor and opens their paired watch
- **THEN** the watch offers the active game with the guest's display name and opens the normal player one-scorer scorecard

### Requirement: Choose a watch scoring gesture comfortably

Both watches SHALL present Tap to score and Swipe left to score as large selectable rows with a recognizable selected state during two-watch scoring. Choosing a preference SHALL save it immediately with no scoring side effect. Automatic navigation to the scoring face SHALL pause during deliberate selection.

#### Scenario: Select a gesture on a small watch

- **WHEN** the wearer opens gesture selection and chooses either gesture
- **THEN** both options are readable and touchable, the chosen gesture is visibly selected and persisted, and no point is submitted

### Requirement: Maintain a consistent watch scoreboard

Wear OS SHALL place the wearer on the left and the opponent on the right, with matching bezel progress arcs. Apple Watch SHALL stack full-width scorecards with the wearer above the opponent. In player mode, both watches SHALL keep those positions fixed across serve or permission changes and prioritize reconciliation feedback.

#### Scenario: Another player takes over scoring

- **WHEN** a saved scoring change makes the watch read-only
- **THEN** the score face identifies that the opponent is scoring and ignores point gestures
- **AND** changing who scores does not rearrange player positions

#### Scenario: A queued point is rejected or a switch-hands cue occurs

- **WHEN** the watch receives simultaneous status and scoring feedback
- **THEN** the watch shows the most important feedback in a dedicated status area without covering either score

### Requirement: Isolate watch scoring from courtside games

Paired Android and iPhone bridges SHALL NOT publish watch hints or remember `courtside` games, and SHALL keep relaying watch traffic for non-`courtside` games concurrently while the phone displays a `courtside` scoreboard. Under watch protocol `v4`, watches SHALL render any directly opened `courtside` snapshot read-only (`canScore: false`) with a courtside notice; watches below protocol `v4` SHALL receive a clear rejection message.

#### Scenario: Operator plays on watch while a guest scores a courtside match on the paired phone

- **WHEN** a playing `operator` is scoring their own `single` or `two-watch` game on Wear OS or Apple Watch and starts a `courtside` game for two other competitors on their paired phone
- **THEN** the phone does not overwrite the remembered watch game or push a watch hint for the `courtside` game
- **AND** points tapped on the operator's watch continue relaying through the paired phone to the operator's own game while the guest taps points for the `courtside` game on the phone screen

#### Scenario: Protocol v4 watch opens a courtside game directly

- **WHEN** a Wear OS or Apple Watch running protocol `v4` opens a `courtside` game (for example, via a saved game invitation)
- **THEN** the watch displays the live score read-only with a `Scored courtside` notice, disables gesture scoring, omits watch scoring-mode switches, and omits watch takeover

#### Scenario: Older watch opens a courtside game

- **WHEN** a watch running protocol below `v4` requests a snapshot for a `courtside` game
- **THEN** the paired phone rejects the snapshot with `"This game is scored on a courtside device."` without crashing watch decoding
- **AND** `single` and `two-watch` games remain accessible on older watches

### Requirement: Minimize watch scoring round trips and idle polling

Both Wear OS and Apple Watch SHALL deliver queued point, correction, and mode mutations directly through their paired phone without blocking behind unrelated game-offer or full-snapshot reads, and their paired phones SHALL confirm each watch mutation in a single backend HTTP request via the compact scoreboard mutation view. Watches SHALL persist outbox state off the UI thread and SHALL avoid redundant polling or Bluetooth refresh storms during active live-hint delivery or on finished games.

#### Scenario: Scorer taps a point on Apple Watch during an active game

- **WHEN** the wearer records a point on Apple Watch while a game is selected
- **THEN** the watch persists the pending point off `@MainActor` and sends the command immediately to iPhone without waiting for an `.offers` or `.snapshot` round trip
- **AND** iPhone submits the mutation with `?view=scoreboard` and returns the confirmed snapshot in a single backend HTTP call

#### Scenario: Wear OS receives a live connection ready event

- **WHEN** the Android phone bridge establishes or renews a competition event stream for Wear OS and the competition revision has not changed
- **THEN** the phone bridge does not push a spurious `changed` Bluetooth wake-up to the watch
- **AND** Wear OS persists pending commands on a background I/O dispatcher and confirms points in a single backend HTTP round trip without firing periodic `/api/health` warm-up calls

#### Scenario: A watch displays a finished game

- **WHEN** a watch shows a confirmed finished game result
- **THEN** it stops rapid active-game polling and does not repeatedly fetch active game offers while staying on the result view

### Requirement: Operate a match from a paired watch

When the signed-in wearer operates a live game (`viewerRole: "operator"`), Wear OS and Apple Watch SHALL present a dedicated operator scorecard using direct spatial taps with distinct per-side haptics instead of player-relative tap/swipe gestures. Horizontal swipes SHALL NOT score, holding anywhere SHALL undo the last eligible rally, accidental-input guards SHALL remain active, and management SHALL offer a local side-swap toggle while omitting two-watch controls.

#### Scenario: Operator scores both players on Wear OS

- **WHEN** an operator opens a live game they are scoring on Wear OS and taps the left court half, waits past the lockout, and taps the right court half
- **THEN** the watch awards one point to the left player with one short pulse, then awards one point to the right player with two short pulses
- **AND** a horizontal swipe across the live face or a tap in the center seam deadzone records no point

#### Scenario: Operator scores both players on Apple Watch

- **WHEN** an operator opens a live game they are scoring on Apple Watch and taps the top card, waits past the lockout, and taps the bottom card
- **THEN** the watch awards one point to the top player with upward tactile feedback and then one point to the bottom player with downward tactile feedback
- **AND** a horizontal swipe across the live face records no point

#### Scenario: Operator swaps table sides locally on watch

- **WHEN** an operator selects Swap sides (Wear OS) or Swap players (Apple Watch) on the management page
- **THEN** the two player halves/cards swap positions locally on the watch without a server write
- **AND** subsequent taps on each half/card credit the player currently displayed in that half/card

#### Scenario: Operator undoes the last point by holding on watch

- **WHEN** an operator holds and releases one finger on the live watch face with an eligible point displayed
- **THEN** the watch undoes that exact latest point (locally if unsent, or via server correction if saved) without awarding a point

#### Scenario: Older watch opens an operator game

- **WHEN** a watch running an earlier scoring protocol (below protocol v3) requests a snapshot for an operator-scored game
- **THEN** the paired phone rejects the snapshot with a clear message instructing the user to update Uchiva on their watch
- **AND** player-mode games remain accessible on older watches

#### Scenario: Operator views a completed match on watch

- **WHEN** an operated game finishes with a confirmed winner on Wear OS or Apple Watch
- **THEN** the watch shows the confirmed winner result and final score without triggering a personal wearer-win celebration aura, and offers Rematch on the final-score face and Finish on the management page when eligible

### Requirement: Recheck game visibility through the paired phone

Wear OS and Apple Watch SHALL use the paired phone's signed-in viewer for game visibility and continue applying watch eligibility rules. The phone SHALL relay only authorized game offers, snapshots, and handoffs. When the phone confirms a game is unavailable to the viewer, both devices SHALL clear the watch's remembered snapshot for that game and stop displaying or replaying actions for it.

#### Scenario: Non-friends play a watch-eligible game

- **WHEN** a signed-in participant plays a watch-eligible game against a registered competitor who is not their friend
- **THEN** the paired watch can discover and open their own game and use their eligible scoring controls

#### Scenario: A remembered game becomes unavailable

- **WHEN** a paired phone confirms that the last selected watch scoreboard is hidden or missing
- **THEN** the watch stops displaying that scoreboard, discards pending actions for it, and offers an unavailable state or another authorized game

#### Scenario: The connection drops during authorized scoring

- **WHEN** the watch temporarily loses its phone connection without receiving a confirmed denial
- **THEN** it retains authorized scoring and retry state under the existing offline scoring rules
- **AND** the phone rechecks access before relaying actions or sending a new snapshot on reconnect

### Requirement: Keep Apple Watch scoring free from mirrored iPhone Live Activities

Under the default iPhone Live Activity policy, the paired iPhone app SHALL immediately end and suppress any iOS Live Activity for a game while the paired Apple Watch is actively viewing or scoring that game, so watchOS does not mirror a Smart Stack Live Activity panel over the native Apple Watch scoreboard. The iPhone app SHALL expose a persisted Live Activity preference allowing the user to choose **Off while using Apple Watch** (default), **Always on**, or **Off**.

#### Scenario: Player starts a game on iPhone and switches to Apple Watch

- **WHEN** a player starts a live game on iPhone (starting an iPhone Live Activity) and then opens that game on their paired Apple Watch under the default policy
- **THEN** the paired iPhone ends that game's Live Activity immediately
- **AND** subsequent live score updates from watch, phone, or server do not restart the Live Activity while the watch remains on that game

#### Scenario: Player plays strictly on iPhone without opening the watch app

- **WHEN** a player views or scores a live non-courtside game on iPhone without opening that game on a paired Apple Watch under the default policy
- **THEN** the iPhone displays and updates its Lock Screen and Dynamic Island Live Activity normally

#### Scenario: Player disables Live Activities completely on iPhone

- **WHEN** a player selects **Off** for Live Activities in the iPhone account menu
- **THEN** the iPhone ends any active Uchiva Live Activity immediately and starts no new Live Activities until the user changes the setting

#### Scenario: Player opts into keeping Live Activities on during watch play

- **WHEN** a player selects **Always on** for Live Activities in the iPhone account menu
- **THEN** the iPhone starts and updates its Live Activity during live non-courtside games even while the paired Apple Watch is open on that game

#### Scenario: Player leaves the game on Apple Watch and returns to iPhone

- **WHEN** the player leaves the game on Apple Watch (returning to Offers/Games) or signs out and later views a live game on iPhone
- **THEN** the iPhone clears watch suppression for the left game so iPhone-only viewing can display a Live Activity again under the default policy

### Requirement: Sync Wear OS live scores during ambient and wrist-down states

While a live game is selected on Wear OS, the paired Android phone SHALL push authoritative compact snapshots over immediate and durable Wear OS Data Layer channels whenever the competition revision advances. Wear OS SHALL receive and silently apply pushed snapshots during ambient mode or while the live-game service keeps the session active, without playing haptics or accepting scoring input while ambient.

#### Scenario: Opponent scores while Wear OS is in ambient mode

- **WHEN** Wear OS enters ambient mode during a live game and the opponent saves a point
- **THEN** the paired Android phone fetches and pushes the updated compact snapshot over the Data Layer
- **AND** Wear OS applies the snapshot silently while ambient so the ambient score and history version reflect the saved point before the wearer wakes the screen

#### Scenario: Wearer wakes Wear OS after a missed update in two-watch mode

- **WHEN** Wear OS wakes from ambient mode after a temporary link pause and initiates wake reconciliation
- **THEN** Wear OS shows a brief syncing status while confirming the latest snapshot
- **AND** a two-watch tap during that brief wake reconciliation waits for the wake snapshot to settle before dispatching, avoiding a stale-revision rejection when the opponent already scored

### Requirement: Start a match against another competition opponent from the watch

When the signed-in wearer belongs to an open competition as a roster `player` or `operator` and has no blocking active game, Wear OS and Apple Watch SHALL let the wearer pick an eligible roster opponent, adjust point target (`11` or `21`) and eligible scoring mode (`single` or `two-watch`), and start the game through the paired phone, opening the saved 0–0 scoreboard on confirmation.

#### Scenario: Switch opponents right after finishing a game

- **WHEN** a game finishes in an open competition with three or more roster members and the wearer views the final-score face on Wear OS or Apple Watch
- **THEN** the watch offers **Next opponent** alongside any eligible **Rematch** action
- **AND** selecting **Next opponent** opens that competition's roster so the wearer can pick a different opponent and start a new 0–0 game without using the phone

#### Scenario: Start a new match from the idle watch home screen

- **WHEN** the wearer has no active game on Wear OS or Apple Watch and belongs to exactly one open competition
- **THEN** the watch offers a direct action to pick an opponent from that competition's roster instead of only directing the user to phone or web

#### Scenario: Choose among multiple open competitions

- **WHEN** the wearer has no active game and belongs to multiple open competitions
- **THEN** the watch lets the wearer select an open competition (ordered by most recent activity) before picking an opponent from its roster

#### Scenario: Roster shows availability, guests, and smart scoring defaults

- **WHEN** the wearer views a competition roster on Wear OS or Apple Watch
- **THEN** each eligible opponent displays their name, competition win count, a `Guest` badge when applicable, and a `Playing` state when currently in another live game
- **AND** selecting a registered opponent with `twoWatchEligible: true` preselects two-watch scoring while selecting a guest or unready opponent defaults to one-scorer mode, with one-tap toggles for `11` / `21` and eligible scoring mode

#### Scenario: Lost watch reply during match creation

- **WHEN** the paired phone disconnects before the watch receives confirmation of a watch-initiated game creation
- **THEN** the watch shows that game creation is unconfirmed and retries the exact same `actionId` on reconnect without creating duplicate games

#### Scenario: Chosen opponent starts another game simultaneously

- **WHEN** another player starts a game with the chosen opponent before the watch request commits
- **THEN** the backend rejects the request with a busy-player error, no duplicate game is created, and the watch refreshes roster availability and explains why the match could not start
