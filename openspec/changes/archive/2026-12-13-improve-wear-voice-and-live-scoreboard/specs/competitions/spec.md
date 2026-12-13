# Spec Delta

## MODIFIED Requirements

### Requirement: Receive live updates while viewing a competition

The web and Android phone apps SHALL refresh saved competition and game state automatically while a registered player views an open competition or its scoreboard in the foreground. Covered changes SHALL include starting a game or rematch, scoring, finishing or abandoning a game, and ending the competition. A participant viewing the source scoreboard SHALL follow a newly saved rematch of that game. Other viewers SHALL keep their selection. The apps SHALL apply only authorized, saved state.

#### Scenario: Another device saves a point or terminal result

- **WHEN** an organizer awards a point, finishes or abandons a game, or ends the competition while another signed-in device is viewing it
- **THEN** the observing web or Android phone view shows the saved score and outcome without requiring a manual refresh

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

#### Scenario: Voice saves a point or an undo on another device

- **WHEN** a voice score or correction commits while another signed-in web or Android phone viewer has a healthy foreground live connection to the affected competition
- **THEN** the saved revision is delivered on that connection and the viewer refreshes the affected competition without waiting for a fallback poll
- **AND** the scoreboard applies the score, result, and available history from confirmed state

#### Scenario: Voice preparation or preview finishes without a save

- **WHEN** a voice clip is previewed, rejected, or recognized without committing a score or correction
- **THEN** it does not publish a competition revision or change another viewer's scoreboard
