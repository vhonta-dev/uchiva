# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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

### Requirement: Operate the manual watch scoreboard

Wear OS SHALL make the whole first page of a live game one scoring surface for an eligible scorer. In one-scorer mode, a tap anywhere SHALL award a point to the wearer and a right-to-left horizontal swipe SHALL award a point to the opponent. Both names and scores SHALL stay visible, and the page SHALL show no aiming targets. Undo, Redo and Finish SHALL stay on the second page. The watch SHALL reconcile saved changes from every client and give other viewers read-only scores.

#### Scenario: Swipe between points and game actions

- **WHEN** either player opens a game on a round watch
- **THEN** the first page shows the wearer's name and score in the top row and the opponent's in the bottom row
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

### Requirement: Use one continuous scoring surface on Wear OS

Wear OS SHALL present the two players on one continuous Uchiva navy scoreboard. The whole face SHALL accept eligible scoring gestures. The management page SHALL label the available game actions and show the result and connection status.

#### Scenario: Open a game on a round watch

- **WHEN** a player opens a game on Wear OS
- **THEN** the scoreboard shows the wearer in the top row and the opponent in the bottom row
- **AND** swiping up opens the management page and swiping down returns to the points

#### Scenario: Touch either row or the surrounding face

- **WHEN** a single scorer taps either row or the space around it, then swipes right to left after the point lockout
- **THEN** the tap adds a point for the wearer and the swipe adds a point for the opponent

### Requirement: Use one accessible Apple Watch scoring surface

Apple Watch SHALL show the wearer's name and score above the opponent's on one continuous live face. In one-scorer mode, the scorer SHALL be able to tap anywhere for their own point or swipe right to left for the opponent. The wearer SHALL be able to navigate up to management and down to the score. Scores, serve state, and available actions SHALL be accessible with VoiceOver.

#### Scenario: Score without aiming at a row

- **WHEN** the single scorer taps either row or its surrounding space, then swipes right to left after the point lockout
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
- **THEN** taps and scoring swipes are ignored and the management page offers one-scorer takeover only to an eligible participant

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
