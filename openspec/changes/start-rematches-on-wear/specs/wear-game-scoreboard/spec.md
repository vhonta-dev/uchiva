# Spec Delta

## ADDED Requirements

### Requirement: Offer rematch on the final-score face

Wear OS SHALL show **Rematch** beneath a confirmed winning result for the eligible organizer. The watch SHALL submit through the paired phone and open the exact saved successor at its confirmed score. Swiping up SHALL still open the management page and its available **Finish** action.

#### Scenario: The winning point is still saving

- **WHEN** a queued point would win the game and has yet to be confirmed
- **THEN** the watch shows the displayed score while it saves and offers no Rematch action until the result is confirmed

#### Scenario: Start from the final score

- **WHEN** the organizer taps Rematch on an eligible confirmed result and creation succeeds
- **THEN** the initiating watch opens the new scoreboard immediately using its saved game reference

#### Scenario: Use Finish from the second page

- **WHEN** the organizer swipes up on the final-score face while Rematch is offered
- **THEN** the watch opens the management page without invoking Rematch
- **AND** the organizer can choose Finish there when eligible

#### Scenario: Confirm after a lost reply

- **WHEN** the phone disconnects before the watch learns the rematch outcome
- **THEN** the watch shows that the rematch is unconfirmed and reconciles or retries the same request on reconnect before opening the successor
- **AND** the watch never opens a game belonging to another account, source, or competition

### Requirement: Follow a saved rematch on Wear OS

A participant's watch SHALL follow a direct rematch saved after its source scoreboard was opened, including after reconnect. The watch SHALL keep a deliberately reopened result selected if the successor was already known when that view started.

#### Scenario: A participant follows an open source scoreboard

- **WHEN** an organizer on any client starts a rematch while either participant's watch is showing the source
- **THEN** the watch opens the saved successor and reconciles its current score and permissions

#### Scenario: A participant reviews the original result

- **WHEN** a participant deliberately opens a finished source game after a rematch already exists
- **THEN** the watch shows the original result and offers no second direct Rematch
