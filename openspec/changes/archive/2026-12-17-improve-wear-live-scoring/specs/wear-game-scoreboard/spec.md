# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
