# Spec Delta

## ADDED Requirements

### Requirement: Score without collecting audio

Uchiva SHALL use manual scoring controls on web, Android phone, and Wear OS. The app SHALL neither request microphone access nor capture or process audio for scoring. Uchiva SHALL use visual, haptic, or platform accessibility feedback as appropriate to the device.

#### Scenario: Score with the current clients

- **WHEN** an authorized player opens a game and uses the manual point or correction controls
- **THEN** the app saves and reconciles the authorized action without requesting microphone access or generating spoken prompts

#### Scenario: Submit to a retired voice route

- **WHEN** a caller sends audio or a saved voice command to a retired scoring route
- **THEN** the service rejects the request without processing audio, writing a score, or publishing a competition revision

### Requirement: Receive live updates for saved competition changes

The web and Android phone apps SHALL refresh saved competition and game state automatically while a registered player views an open competition or its scoreboard in the foreground. Covered changes SHALL include starting a game or rematch, scoring, finishing or abandoning a game, and ending the competition. A participant viewing the source scoreboard SHALL follow a newly saved rematch of that game. Other viewers SHALL keep their selection. The apps SHALL apply only authorized, saved state.

#### Scenario: Another device saves a point or terminal result

- **WHEN** an organizer awards a point, finishes or abandons a game, or ends the competition while another signed-in device is viewing it
- **THEN** the observing web or Android phone view shows the saved score and outcome without requiring a manual refresh
- **AND** a viewer with a healthy live connection refreshes after the saved revision without waiting for a fallback poll

#### Scenario: Another device creates a game or rematch

- **WHEN** a new game or rematch is saved and another signed-in player is viewing the competition detail
- **THEN** the new game appears in the list and the saved results remain visible
- **AND** a viewer on another game's scoreboard stays on that scoreboard

#### Scenario: A participant follows a rematch

- **WHEN** the organizer starts a rematch while a participant is viewing the source scoreboard
- **THEN** the participant's client opens the scoreboard for the saved rematch, including after reconnecting if that scoreboard is still selected

#### Scenario: A spectator stays or a player opens history

- **WHEN** a spectator sees the source scoreboard during a rematch or a player opens it after the rematch is already visible in saved state
- **THEN** the client keeps the source scoreboard selected

#### Scenario: Access is denied

- **WHEN** an anonymous, unregistered, or no longer authorized caller tries to establish or renew a live connection
- **THEN** the service rejects the connection and reveals no competition events

## REMOVED Requirements

### Requirement: Receive live updates while viewing a competition

**Reason**: The original live update requirement includes scenarios for voice uploads and scoring.
**Migration**: Use the replacement requirement for saved competition changes, including manual points and corrections.
