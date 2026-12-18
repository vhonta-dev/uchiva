## ADDED Requirements

### Requirement: Choose a watch scoring gesture comfortably

Both watches SHALL present Tap to score and Swipe left to score as large selectable rows with a recognizable selected state during two-watch scoring. Choosing a preference SHALL save it immediately with no scoring side effect. Automatic navigation to the scoring face SHALL pause during deliberate selection.

#### Scenario: Select a gesture on a small watch

- **WHEN** the wearer opens gesture selection and chooses either gesture
- **THEN** both options are readable and touchable, the chosen gesture is visibly selected and persisted, and no point is submitted

### Requirement: Maintain a consistent watch scoreboard

Both watches SHALL show the wearer in the top row and the opponent in the bottom row in either scoring mode. When serve or scoring permission changes, names and scores SHALL keep their positions. The score face SHALL communicate when scoring is controlled by the opponent and prioritize important reconciliation feedback.

#### Scenario: Another player takes over scoring

- **WHEN** a saved scoring change makes the watch read-only
- **THEN** the score face identifies that the opponent is scoring and ignores point gestures
- **AND** changing who scores does not rearrange player rows

#### Scenario: A queued point is rejected or a switch-hands cue occurs

- **WHEN** the watch receives simultaneous status and scoring feedback
- **THEN** the watch shows the most important feedback in a dedicated status area without covering either score

## MODIFIED Requirements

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
