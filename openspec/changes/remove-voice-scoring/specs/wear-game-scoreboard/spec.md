# Spec Delta

## ADDED Requirements

### Requirement: Operate the manual watch scoreboard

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

## REMOVED Requirements

### Requirement: Operate the watch scoreboard

**Reason**: The original requirement includes a voice scoring scenario.
**Migration**: Use the manual watch scoreboard requirement for touch controls, game actions, and reconciliation.

### Requirement: Announce switch hands on the watch

**Reason**: The original requirement asks the app to generate spoken prompts.
**Migration**: Use the switch-hands feedback requirement for vibration, visuals, and platform accessibility.

### Requirement: Show the selected Wear game from confirmed state

**Reason**: The original requirement includes confirmation of a voice command.
**Migration**: Use the replacement confirmed-state requirement for points recorded on the watch and for validating saved state.
