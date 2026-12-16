# Wear Voice Scoring

## MODIFIED Requirements

### Requirement: Show voice activity around the Wear OS scoreboard

While voice scoring listens on Wear OS, the points page SHALL use a scoreboard-edge glow to distinguish listening, recording, and waiting. Wear voice cues, status, consent, and controls SHALL follow the Uchiva Design System. Brightness, pulse, and accessible status SHALL convey changes without relying on color alone. Actionable errors SHALL be available to assistive technology and on the actions page. Routine state text stays off the points page.

#### Scenario: An armed session hears a command

- **WHEN** voice scoring is ready, detects speech for a command, and sends the clip for recognition
- **THEN** the edge changes from a soft steady listening glow to a brighter pulsing recording glow, then to a dimmer steady waiting glow until the response is resolved
- **AND** a ready session then returns to the listening glow

#### Scenario: Speech arrives during a pending request

- **WHEN** another sound or command is detected before recognition or saving completes
- **THEN** the edge continues to show waiting while the previous request is pending

#### Scenario: Voice scoring stops or encounters an error

- **WHEN** the organizer mutes voice scoring or the session stops because microphone access or the connection is unavailable
- **THEN** the listening glow clears and the actions page shows any actionable error

#### Scenario: A clip can safely be retried

- **WHEN** a clip is discarded, unclear, or fails before a save can have committed
- **THEN** the watch shows a brief distinct failure glow, speaks a short “Try again” prompt when local audio is available, and allows a fresh command when capture is ready
- **AND** the watch does not interpret its own prompt as a scoring command

#### Scenario: Animation or local speech is unavailable

- **WHEN** animations are disabled or local speech cannot play
- **THEN** the watch represents recording and failure with a steady treatment and an accessible state, and retains the actionable message

#### Scenario: Preview a command

- **WHEN** the organizer uses voice preview
- **THEN** the actions page still shows the transcript and matched action or the failure
