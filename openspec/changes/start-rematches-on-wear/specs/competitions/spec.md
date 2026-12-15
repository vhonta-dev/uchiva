# Spec Delta

## MODIFIED Requirements

### Requirement: Start a rematch

Only the game organizer SHALL be able to start a rematch from their finished game in an open competition, provided they are one of its players. The backend SHALL create a new game in the same competition with the same players and point target, with both scores at zero. The web, Android phone, and Wear OS apps SHALL offer Rematch only to the organizer on eligible scoreboards and open the new scoreboard on success. A source game SHALL have at most one new direct successor.

#### Scenario: Start a rematch from a finished game

- **WHEN** the game organizer who played selects Rematch from a finished game in an open competition
- **THEN** the backend creates a new game with the original players and point target, records the same organizer for the rematch, preserves the finished result, and the client opens the new scoreboard at 0–0

#### Scenario: A different player views or requests a rematch

- **WHEN** the opponent or a separate competition organizer views an eligible scoreboard or sends a rematch request directly
- **THEN** the app hides Rematch and the backend denies the request without creating a game

#### Scenario: The source game or competition is ineligible

- **WHEN** the organizer requests creation of a rematch for a game outside the competition, a game that has no winner, or a game in an ended competition
- **THEN** the backend rejects the request without creating a game

#### Scenario: Another device already started the rematch

- **WHEN** authorized requests for the same source reach the backend more than once, including concurrently
- **THEN** the backend saves one direct successor and reuses it for eligible requests, with one saved invitation and rematch history link per applicable recipient and source

#### Scenario: A stale request refers to a corrected result

- **WHEN** a client sends a request for a specific saved result that has since been corrected and no rematch was created for that request
- **THEN** the system rejects the stale request and refreshes the source before the organizer can choose again

#### Scenario: Start another game after a rematch

- **WHEN** the successor finishes and its eligible organizer rematches it
- **THEN** a new direct successor starts at 0–0 and all earlier results stay in the competition history
