# Spec Delta

## ADDED Requirements

### Requirement: Navigate the native iPhone app

The iPhone app SHALL give signed-in players access to Competitions, Stats, and Players from its main navigation. Account and privacy actions SHALL be discoverable from the app. A player SHALL be able to return from a scoreboard to the competition or Stats view that opened it.

#### Scenario: Move between phone destinations

- **WHEN** a signed-in player opens the main navigation on iPhone
- **THEN** the player can reach Competitions, Stats, Players, Sign out, Delete account, and the privacy policy

#### Scenario: Return from the scoreboard

- **WHEN** a player returns from a scoreboard opened from a competition or Stats
- **THEN** the app restores the source view and its relevant selection
