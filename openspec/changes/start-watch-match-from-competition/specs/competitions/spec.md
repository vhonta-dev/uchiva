# Spec Delta

## ADDED Requirements

### Requirement: Provide compact open-competition rosters for watch match setup

The backend SHALL expose an authenticated `GET /api/competitions/watch-setup` route returning open competitions where the caller is a roster `player` or `operator`, ordered by recent activity. Each entry SHALL include competition metadata, default target, last opponent ID, and each eligible opponent's role, win count, active-game busy state, and privacy-preserving `twoWatchEligible` flag.

#### Scenario: Roster member queries open competitions for watch setup

- **WHEN** an approved player on the roster of an open competition calls `GET /api/competitions/watch-setup`
- **THEN** the backend returns that open competition with all other roster members (`player`, `operator`, and `guest`), their win counts in that competition, whether each member currently has an in-progress game, and `twoWatchEligible`
- **AND** ended competitions and competitions where the caller is not on the roster are omitted

#### Scenario: Opponent is a guest or lacks recent watch readiness

- **WHEN** a roster member is a `guest` or either player lacks recent compatible watch readiness
- **THEN** `twoWatchEligible` is `false` for that opponent and no device metadata is returned

### Requirement: Support idempotent game creation and compact scoreboard projection

`POST /api/competitions/:id/games` SHALL accept an optional UUIDv4 `actionId` and optional `?view=scoreboard` query parameter. Retrying the same `actionId` by the same actor with matching payload SHALL return the existing game, while conflicting reuse SHALL return `409`. When `?view=scoreboard` is set, the response SHALL return the compact watch scoreboard projection.

#### Scenario: Retried game creation returns the original game

- **WHEN** a client submits `POST /api/competitions/:id/games` with an `actionId` and later retries the identical request with the same `actionId`
- **THEN** the backend returns the original created game without inserting a duplicate row, invitation, or competition revision

#### Scenario: Conflicting action ID reuse is rejected

- **WHEN** a caller submits an existing `actionId` with a different opponent, target, or scoring mode
- **THEN** the backend rejects the request with `409` and preserves the original game
