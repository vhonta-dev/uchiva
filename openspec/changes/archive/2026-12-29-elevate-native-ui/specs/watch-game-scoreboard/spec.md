# Spec Delta

## MODIFIED Requirements

### Requirement: Use one accessible Apple Watch scoring surface

Apple Watch SHALL display the wearer's score in the leading circular progress ring and the opponent's score in the trailing circular progress ring on one continuous live face, with color fill and serve pips identifying the active server. In one-scorer mode, a tap anywhere SHALL score for the wearer and a right-to-left swipe SHALL score for the opponent. Vertical paging SHALL move between score and management, and all states SHALL be VoiceOver-accessible.

#### Scenario: Score without aiming at a row

- **WHEN** the single scorer taps either ring or its surrounding space, then swipes right to left after the point lockout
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

### Requirement: Maintain a consistent watch scoreboard

Wear OS SHALL place the wearer in the upper hemisphere and the opponent in the lower hemisphere of its round Dual-Arc Illuminated Dome using flat matte tonal fills, dual bezel progress arcs, and generous horizontal inset from the circular edge. Apple Watch SHALL place the wearer in the leading circular progress ring and the opponent in the trailing ring. Both watches SHALL keep player positions fixed across serve or permission changes and prioritize reconciliation feedback.

#### Scenario: Another player takes over scoring

- **WHEN** a saved scoring change makes the watch read-only
- **THEN** the score face identifies that the opponent is scoring and ignores point gestures
- **AND** changing who scores does not rearrange player positions

#### Scenario: A queued point is rejected or a switch-hands cue occurs

- **WHEN** the watch receives simultaneous status and scoring feedback
- **THEN** the watch shows the most important feedback in a dedicated status area without covering either score
