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
