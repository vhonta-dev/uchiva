# Spec Delta

## MODIFIED Requirements

### Requirement: Replay game history

The system SHALL retain an ordered, append-only record of committed game creation, points, finishing, abandonment, reopening, corrections and rematch links, with event identity, actor or cause, server time and game sequence. Analytics SHALL be able to reconstruct the saved score and effective rally order for retained games. Account deletion SHALL remove the history of affected matches, including commands and events that identify the deleted account.

#### Scenario: Rematch or competition closure

- **WHEN** a rematch starts or competition closure abandons active games
- **THEN** the affected histories identify the linked game or closure and preserve the score and outcome

#### Scenario: One-time competition reset

- **WHEN** the event-history cutover migration completes
- **THEN** all pre-cutover competitions, games, roster entries, invitations and point actions are cleared, and player profiles and friendship records are preserved exactly

#### Scenario: First event of a new game

- **WHEN** a game or rematch is created after cutover
- **THEN** its first event records creation at 0–0 with its players, organizer and target so replay begins at the first rally

#### Scenario: An account's match history is erased

- **WHEN** a match involving the account or retaining identifying history for it is deleted during account deletion
- **THEN** its associated commands, events, correction targets, and rematch references are removed or cleared with the match
- **AND** retained matches still replay their saved scores and support eligible corrections
