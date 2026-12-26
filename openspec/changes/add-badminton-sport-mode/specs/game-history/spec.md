# game-history Delta Specification

## MODIFIED Requirements

### Requirement: Replay game history

The system SHALL retain an ordered, append-only record of committed match creation (sport, rules, sides, initial serving side), side-attributed rally points (`side: 0 | 1`, plus `player_id` for `1v1`), finishing, abandonment, reopening, corrections, and rematch links. Replaying effective commands through the match's `SportEngine` SHALL reconstruct the exact `MatchState`. Account deletion SHALL erase affected `1v1` and `2v2` match histories.

#### Scenario: Rematch or competition closure

- **WHEN** a rematch starts or competition closure abandons active games
- **THEN** the affected histories identify the linked game or closure and preserve the score and outcome

#### Scenario: One-time competition reset

- **WHEN** the event-history cutover migration completes
- **THEN** all pre-cutover competitions, games, roster entries, invitations and point actions are cleared, and player profiles and friendship records are preserved exactly

#### Scenario: First event of a new game

- **WHEN** a game or rematch is created after cutover
- **THEN** its first event records creation at 0–0 with its players, organizer, sport, and rules so replay begins at the first rally

#### Scenario: An account's match history is erased

- **WHEN** a match involving the account or retaining identifying history for it is deleted during account deletion
- **THEN** its associated commands, events, correction targets, and rematch references are removed or cleared with the match
- **AND** retained matches still replay their saved scores and support eligible corrections

#### Scenario: Replay a Best-of-3 2v2 Badminton match

- **WHEN** the system replays effective `award_point` commands (`side: 0 | 1`) for a Best-of-3 `2v2` Badminton match
- **THEN** the replayed `MatchState` reproduces every completed game score, the current game score, serving side, `R`/`L` court side, and match winner exactly

### Requirement: Correct the latest eligible game action

In `single` mode, only the organizer SHALL undo and redo points or abandonment while the competition is open and unlocked. In `two-watch` (`1v1` or `2v2`), a participant SHALL undo/redo only their own latest eligible action while the organizer may correct either side. Undoing a point that ended a Best-of-3 game SHALL reopen the previous game, and undoing a match winner SHALL reopen the match if no participant has another live match.

#### Scenario: Correct a winning point

- **WHEN** the organizer undoes the last point at 11–9
- **THEN** the game reopens at 10–9, clears the winner and resumes elapsed time from original creation; redoing restores the winning result

#### Scenario: Undo explicit abandonment

- **WHEN** the organizer undoes abandonment
- **THEN** the saved score resumes in progress and redo can restore the abandonment

#### Scenario: Analytics after correction

- **WHEN** a mistaken winning point is undone and the other side scores
- **THEN** the audit includes all three actions and the rally sequence counts only the effective point

#### Scenario: Locked history

- **WHEN** a rematch has been saved or the competition has ended
- **THEN** all new corrections are rejected and saved outcomes are preserved

#### Scenario: Undo across an automatic Best-of-3 game transition

- **WHEN** Side 1 wins Game 1 (`21–18`), advancing automatically to Game 2 (`0–0`), and the organizer immediately selects Undo
- **THEN** Game 2 is removed, Game 1 reopens at `20–18` with Side 1's prior serve/court state restored, and selecting Redo restores `21–18` and Game 2 at `0–0`

### Requirement: Show the selected game's rally history

Web, Android phone, and iPhone scoreboards SHALL show a point-by-point timeline for active and completed matches. Anyone who can view the scoreboard SHALL read it, with each counted rally showing the scoring side and resulting score in order. In Best-of-3 matches, viewers SHALL be able to view rallies per game (Game 1, Game 2, Game 3).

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

#### Scenario: Inspect per-game rally history in Best of 3

- **WHEN** a viewer opens rally history on a Best-of-3 Badminton scoreboard currently in Game 3
- **THEN** the timeline shows Game 3 rallies by default and allows viewing the completed Game 1 and Game 2 rally lists separately
