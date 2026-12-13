# Spec Delta

## MODIFIED Requirements

### Requirement: Remind players to switch hands

The web and Android phone game screens SHALL display Switch hands while an in-progress game's saved score is at a switch-hands boundary under the shared rule in `switch-hands-alerts`. The backend SHALL return the saved flag with each game, and clients SHALL display that flag instead of computing their own. The reminder SHALL clear outside those scores and when the game stops.

#### Scenario: Reach a reminder boundary

- **WHEN** an in-progress game to 11 reaches 1–1 or an in-progress game to 21 reaches 3–2
- **THEN** the game screen displays Switch hands

#### Scenario: Score outside a reminder boundary

- **WHEN** an in-progress game to 11 goes from 1–1 to 2–1
- **THEN** the reminder clears

#### Scenario: Deuce

- **WHEN** an in-progress game to 11 goes from 10–10 to 11–10
- **THEN** the game screen displays Switch hands

### Requirement: Record one point

Only the game's current scorer SHALL be able to award one point to a participating player in an in-progress game in an open competition. The game organizer is the scorer until another participant takes over scoring. The backend SHALL record the increment and resulting game state atomically and apply a retried scoring action at most once.

#### Scenario: Organizer awards a point

- **WHEN** the organizer awards one point to a participating player in an in-progress game
- **THEN** the backend increments only that player's score by one and returns the saved game state

#### Scenario: Scoring action is retried

- **WHEN** a successful scoring action is resubmitted with the same action identifier and payload, including after the game has finished
- **THEN** the backend recognizes the existing action without awarding another point

#### Scenario: Scoring is rejected

- **WHEN** a caller other than the organizer attempts to score, a point is addressed to someone outside the game, or a new point is submitted for a terminal game
- **THEN** the backend rejects the request and preserves the score

## ADDED Requirements

### Requirement: Take over scoring of a game in progress

A participant of an in-progress game in an open competition SHALL be able to become the game's organizer from the web, the Android phone or a paired watch. The change SHALL be saved atomically with a new competition revision, reach other viewers as a live update, and leave the score unchanged. Only one participant SHALL be the organizer at a time.

#### Scenario: The wearer did not create the game

- **WHEN** the opponent created the game from the web and the wearer chooses Score from this watch
- **THEN** the wearer becomes the organizer, the watch enables gesture scoring, and the former organizer's controls become read-only

#### Scenario: The former organizer is notified

- **WHEN** a participant takes over scoring
- **THEN** the former organizer's open views show who is now scoring, and each of their devices with switch-hands alerts enabled receives one notification

#### Scenario: Points in flight from the former organizer

- **WHEN** the former organizer's unconfirmed point arrives after the takeover
- **THEN** the backend rejects it and that client rolls it back

#### Scenario: Ended or finished game

- **WHEN** a participant tries to take over a finished, abandoned or ended game
- **THEN** the backend rejects the request and keeps the organizer
