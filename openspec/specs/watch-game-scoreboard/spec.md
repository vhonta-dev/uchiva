# watch-game-scoreboard Specification

## Purpose

Give paired players access to the exact phone-created game and its current score on their watches.

## Requirements

### Requirement: Discover and view a paired game

After a successful phone start, Wear OS SHALL offer the exact saved game on the starter’s paired watch. The opponent SHALL be able to open the game on their watch from the phone’s authorized invitation. A watch viewer SHALL see both names, scores and current result.

#### Scenario: Creator receives no invitation

- **WHEN** a phone creates a game or rematch
- **THEN** its paired watch offers View game for the saved IDs without requiring a self-invitation

#### Scenario: Opponent opens an invitation

- **WHEN** an invited player chooses View game on their paired watch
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

- **WHEN** the scorer lowers their wrist for a rally, then taps the watch without raising the wrist far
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

- **WHEN** the scorer taps for one rally and swipes for the next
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

- **WHEN** the scorer taps twice within one second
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

Wear OS SHALL show **Rematch** beneath a confirmed winning result for the eligible organizer. The watch SHALL submit through the paired phone and open the exact saved successor at its confirmed score. Swiping up SHALL still open the management page and its available **Finish** action.

#### Scenario: The winning point is still saving

- **WHEN** a queued point would win the game and has yet to be confirmed
- **THEN** the watch shows the displayed score while it saves and offers no Rematch action until the result is confirmed

#### Scenario: Start from the final score

- **WHEN** the organizer taps Rematch on an eligible confirmed result and creation succeeds
- **THEN** the initiating watch opens the new scoreboard immediately using its saved game reference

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

Wear OS SHALL make the whole first page of a live game one scoring surface for the player who scores it. A single tap anywhere SHALL award one point to the watch wearer, and a right-to-left horizontal swipe SHALL award one point to the opponent. Both names and scores SHALL stay visible, and the page SHALL show no aiming targets. Undo, Redo and Finish SHALL stay on the second page. The watch SHALL reconcile saved changes from every client and give other viewers read-only scores.

#### Scenario: Swipe between points and game actions

- **WHEN** either player opens a game on a round watch
- **THEN** the first page shows the scorer's name and score in the top row and their opponent's in the bottom row
- **AND** swiping up opens the available management actions, game result and connection status on the second page, and swiping down returns to the points

#### Scenario: Score without looking

- **WHEN** the scorer taps anywhere on the first page, then swipes right to left anywhere on it
- **THEN** the wearer's score increases by one, then the opponent's increases by one, each as soon as the gesture ends

#### Scenario: Swipe in the wrong direction

- **WHEN** the scorer swipes left to right on the first page of a live game
- **THEN** no point is recorded, no confirmation plays, and the watch stays on the game

#### Scenario: Award and correct

- **WHEN** the scorer records a point, the point is saved, and the scorer swipes up and taps Undo
- **THEN** the latest saved point is removed once on watch, phone and web, and Finish remains on the management page

#### Scenario: Phone unreachable or result uncertain

- **WHEN** the paired phone disconnects while a point is unconfirmed
- **THEN** the watch shows how many points are waiting, keeps accepting scoring gestures while the queue has room and the game is live, and reconciles the queued points in order when the phone reconnects

#### Scenario: Return from the management page

- **WHEN** the management page stays open without input for 8 seconds during a live game
- **THEN** the watch returns to the first page so the next tap scores instead of pressing a management action

#### Scenario: Read-only viewer

- **WHEN** a participant who does not score the game opens it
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
- **THEN** the scoreboard shows the scorer in the top row and the opponent in the bottom row
- **AND** swiping up opens the management page and swiping down returns to the points

#### Scenario: Touch either row or the surrounding face

- **WHEN** the scorer taps either row or the space around it, then swipes right to left after the point lockout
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

The Apple Watch app SHALL use the paired iPhone's registered player to offer the games that player started, their eligible game invitations, and any game with waiting score actions. The watch SHALL show how to connect or sign in when it lacks a ready phone session.

#### Scenario: The wearer started the game

- **WHEN** a signed-in iPhone player starts a game for themselves and opens the paired watch app
- **THEN** the watch offers the saved game without requiring an invitation for the creator

#### Scenario: Recover a selected game

- **WHEN** the watch reconnects or reopens with a saved game selection for the current player
- **THEN** it reloads that exact game and its current permissions or explains why it is unavailable

### Requirement: Use one accessible Apple Watch scoring surface

Apple Watch SHALL show the wearer's name and score above the opponent's on one continuous live face. An eligible scorer SHALL be able to tap anywhere for their own point, swipe right to left for the opponent, and navigate up to management and down to the score. Scores, serve state, and available actions SHALL be accessible with VoiceOver.

#### Scenario: Score without aiming at a row

- **WHEN** the eligible scorer taps either row or its surrounding space, then swipes right to left after the point lockout
- **THEN** the watch awards one point to the wearer and one to the opponent, with distinct tactile confirmation

#### Scenario: Reject accidental input

- **WHEN** the user double-taps within one second, swipes left to right, drags diagonally, or makes a canceled, incidental, or multi-finger contact
- **THEN** the watch accepts only a clearly eligible scoring gesture and ignores the remaining contact for scoring and undo

#### Scenario: Manage a live game

- **WHEN** a player swipes up from the score
- **THEN** the watch presents labeled eligible actions and connection status, including Undo and Redo when available
- **AND** during a live game it returns to the score after eight seconds without interaction when accessibility interaction is inactive

#### Scenario: View as a non-scorer

- **WHEN** the player opens a game they can view but cannot currently score
- **THEN** taps and scoring swipes are ignored and the management page offers takeover only to an eligible participant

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

- **WHEN** 40 points are waiting or a pending point takes the displayed game to a win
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

Apple Watch SHALL preserve the selected live scoreboard across wrist-down or temporary suspension. On a device showing the app in its Always On state, the watch SHALL display a dimmed score and ignore scoring during inactive transitions. When active again, it SHALL restore the playable face and reconcile any missed updates.

#### Scenario: Return between rallies

- **WHEN** the wearer raises their wrist or reopens the app after the display dimmed or slept
- **THEN** the watch restores the same game and accepts the first eligible gesture when interactive
- **AND** missed remote changes are reconciled on the next available connection

### Requirement: Finish or follow a rematch on Apple Watch

Apple Watch SHALL offer Rematch beneath an eligible confirmed winning result and Finish on the management page when authorized. Participants viewing the source game SHALL follow a direct successor saved after they opened it. A deliberately reopened historical result SHALL keep its own identity.

#### Scenario: Rematch after a lost reply

- **WHEN** an organizer requests a rematch and reconnects after losing the reply
- **THEN** the watch reconciles that same request and opens only the confirmed direct successor at its current saved score

#### Scenario: Another client finishes or rematches

- **WHEN** another device saves a dismissal or starts a direct rematch while a participant is viewing the source result
- **THEN** the watch follows the confirmed dismissal or successor when it reconciles
- **AND** a spectator or a player reviewing an already known result can continue viewing that result
