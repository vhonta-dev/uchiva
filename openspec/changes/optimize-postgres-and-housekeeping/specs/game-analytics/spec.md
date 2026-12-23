# Spec Delta

## ADDED Requirements

### Requirement: Serve head-to-head analytics from synchronized per-game summaries

The backend SHALL maintain per-game summary metrics synchronized with game completion and undo/redo corrections so head-to-head analytics aggregate compact game summaries instead of replaying all historical rally commands across every match on every request.

#### Scenario: A finished game is recorded or corrected

- **WHEN** a game finishes, is corrected via undo/redo, or is reopened by undoing its winning point
- **THEN** the backend updates or removes that game's summary metrics atomically with the game state so head-to-head analytics reflect exact saved scores, durations, streaks, and clutch metrics without stale values
