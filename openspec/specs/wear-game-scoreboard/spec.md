# wear-game-scoreboard Specification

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

### Requirement: Operate the watch scoreboard

Wear OS SHALL make the whole first page of a live game one scoring surface for the player who scores it. A single tap anywhere SHALL award one point to the watch wearer, and a right-to-left horizontal swipe SHALL award one point to the opponent. Both names and scores SHALL stay visible, and the page SHALL show no aiming targets. Undo, Redo and Finish SHALL stay on the second page. The watch SHALL reconcile saved changes from every client and give other viewers read-only scores.

#### Scenario: Swipe between points and game actions

- **WHEN** either player opens a game on a round watch
- **THEN** the first page shows the organizer's name and score in the left half and their opponent's in the right half
- **AND** swiping up opens the available management actions, game result and connection status on the second page, and swiping down returns to the points

#### Scenario: Score without looking

- **WHEN** the scorer taps anywhere on the first page, then swipes right to left anywhere on it
- **THEN** the wearer's score increases by one, then the opponent's increases by one, each as soon as the gesture ends

#### Scenario: Swipe in the wrong direction

- **WHEN** the scorer swipes left to right on the first page of a live game
- **THEN** no point is recorded, no confirmation plays, and the watch stays on the game

#### Scenario: Award and correct

- **WHEN** the scorer records a point, the point is saved, and the scorer swipes up and taps Undo
- **THEN** the latest saved point is removed once on watch, phone and web, and no gesture on the first page can undo or finish a game

#### Scenario: Phone unreachable or result uncertain

- **WHEN** the paired phone disconnects while a point is unconfirmed
- **THEN** the watch shows how many points are waiting, keeps accepting scoring gestures while the queue has room and the game is live, and reconciles the queued points in order when the phone reconnects

#### Scenario: Return from the management page

- **WHEN** the management page stays open without input for 8 seconds during a live game
- **THEN** the watch returns to the first page so the next tap scores instead of pressing a management action

#### Scenario: Read-only viewer

- **WHEN** a participant who does not score the game opens it
- **THEN** the score refreshes, gestures on the first page do nothing, and the management page offers Score from this watch for a game in progress

#### Scenario: Voice uses the same path

- **WHEN** voice scoring is enabled and a spoken command is accepted
- **THEN** the point enters the same scoring path as a gesture, with the same haptic confirmation and switch-hands handling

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

### Requirement: Announce switch hands on the watch

At each switch-hands boundary in a live game, Wear OS SHALL play a vibration distinct from point haptics and pulse the scoreboard edge for about three seconds. The scorer's watch SHALL cue on recording the point, and other watches SHALL cue on receiving the saved score. Each boundary SHALL cue once per open view. The watch SHALL also speak “Switch hands” when local speech is available and audio is allowed. It SHALL never submit its own cue as a voice command.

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

#### Scenario: Local speech is unavailable

- **WHEN** the boundary is reached and the watch has no usable speech or its media volume is muted
- **THEN** the watch still plays the full switch-hands vibration and visual cue

#### Scenario: Animation is disabled

- **WHEN** the boundary is reached while the system has disabled animations
- **THEN** the watch shows a steady highlight for the same duration and exposes the switch-hands cue to assistive technology

### Requirement: Show the selected Wear game from confirmed state

Wear OS SHALL open the selected game from an authorized snapshot for that game. While points recorded on the watch are unconfirmed, the watch SHALL show the latest confirmed snapshot with those points applied in order. Older snapshots SHALL never roll back a confirmed score, result, correction target or dismissal.

#### Scenario: Open a saved game

- **WHEN** a player opens a game on a connected watch
- **THEN** the scoreboard shows the selected game's saved score and available actions without waiting for the next scheduled refresh

#### Scenario: A manual or voice point is confirmed

- **WHEN** the organizer's watch receives the confirmed game state for a point tapped or called on that watch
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

Wear OS SHALL record a point only for a clear gesture. After each recorded point, it SHALL ignore scoring input for one second. It SHALL ignore touches that move too far to be a tap but do not form a swipe, vertical and diagonal drags, long presses, multi-finger touches and palm-sized contacts. It SHALL stop accepting points once the displayed score finishes the game.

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
