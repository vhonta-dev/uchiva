# game-history Specification

## Purpose

Preserve how a game unfolded and let the organizer correct its recorded outcome across devices.

## Requirements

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

### Requirement: Correct the latest eligible game action

Only the game organizer SHALL be able to undo and redo points or explicit abandonment while the competition is open and the game has no saved rematch. Corrections SHALL identify their target and preserve prior events. A fresh action after undo SHALL clear redo eligibility.

#### Scenario: Correct a winning point

- **WHEN** the organizer undoes the last point at 11–9
- **THEN** the game reopens at 10–9, clears the winner and resumes elapsed time from original creation; redoing restores the winning result

#### Scenario: Undo explicit abandonment

- **WHEN** the organizer undoes abandonment
- **THEN** the saved score resumes in progress and redo can restore the abandonment

#### Scenario: Analytics after correction

- **WHEN** a mistaken winning point is undone and the other player scores
- **THEN** the audit includes all three actions and the rally sequence counts only the effective point

#### Scenario: Locked history

- **WHEN** a rematch has been saved or the competition has ended
- **THEN** all new corrections are rejected and saved outcomes are preserved

### Requirement: Reconcile concurrent actions

The system SHALL apply corrections atomically against the expected game history and deduplicate retries using the original action identity.

#### Scenario: Concurrent change

- **WHEN** another device advances history before the correction commits
- **THEN** the stale correction is rejected and the client can retrieve current eligibility

#### Scenario: Duplicate delivery

- **WHEN** the same accepted action and payload arrive again
- **THEN** the server reports the previous success without appending another event or scoring again

### Requirement: Show the selected game's rally history

Web and Android phone scoreboards SHALL show a point-by-point timeline below the overall score for active and completed games. Anyone who can view the scoreboard SHALL be able to read it. Each counted rally SHALL show the player who scored and the resulting score, in the order played.

#### Scenario: An active game receives a point

- **WHEN** a point is saved on any scoring device
- **THEN** the scoreboard updates its score and shows the new rally from the same saved game state

#### Scenario: A point is undone or redone

- **WHEN** the organizer corrects the score with undo or redo
- **THEN** the timeline reflects the new effective rally sequence and its last score agrees with the scoreboard

#### Scenario: Review completed games and rematches

- **WHEN** a player opens a finished or abandoned game or its separate rematch
- **THEN** the timeline belongs to the selected game and includes its counted rallies up to the saved score

#### Scenario: A game starts at zero

- **WHEN** a new game or rematch has no counted rallies
- **THEN** the scoreboard indicates that no points have been recorded for it

#### Scenario: History is loading or unavailable

- **WHEN** the client has a saved score but cannot yet retrieve the matching timeline
- **THEN** the scoreboard stays usable and identifies the timeline as loading or unavailable
- **AND** the app never presents a timeline from another game or another saved score as current

### Requirement: Review the selected game's rally history on iPhone

The iPhone scoreboard SHALL show the selected game's saved rally progression using an accessible chart or equivalent ordered list. The history SHALL reflect saved corrections, keep each rematch's progression separate, and present an empty, loading, or retry state as applicable.

#### Scenario: Another device saves or corrects a rally

- **WHEN** another device confirms a point, undo, or redo while an iPhone viewer has the scoreboard open
- **THEN** the iPhone shows the updated saved score and effective rally progression upon reconciliation

#### Scenario: Reopen a game after a rematch

- **WHEN** a player opens an earlier game from the competition or Stats
- **THEN** the saved scoreboard and rally history are for the selected game, even when a rematch already exists

### Requirement: Authorize rally history reads

Uchiva SHALL return a game's rally history only to viewers authorized to see that game under `competitions`. A direct history request for a hidden game SHALL return the same response as a request for a missing game.

#### Scenario: An unauthorized viewer requests a known game ID

- **WHEN** a signed-in viewer who cannot see a game requests its rally history by ID
- **THEN** the API reveals no rally, score, or result data and returns the missing-game response

#### Scenario: A player reviews a game against a non-friend

- **WHEN** a registered participant opens the rally history of their own game against a player they have not befriended
- **THEN** its full available rally history is returned

#### Scenario: The Uchiva owner reviews a result

- **WHEN** the approved Uchiva owner opens rally history for a game between two unrelated players
- **THEN** its full available rally history is returned
