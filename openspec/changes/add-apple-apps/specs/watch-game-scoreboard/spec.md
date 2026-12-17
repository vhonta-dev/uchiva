# Spec Delta

## ADDED Requirements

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
