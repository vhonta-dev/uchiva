# Spec Delta

## Purpose

Reward players for notable sport-specific match performances evaluated from their game history through durable background processing, profile and friend views, and dismissible web unlock notifications.

## ADDED Requirements

### Requirement: Define sport-scoped table tennis achievement rules

The system SHALL maintain a sport-scoped registry of history-relative achievement rules, starting with `sport: "table_tennis"`, supporting both tiered (Bronze, Silver, Gold) and one-off milestone achievements. Every achievement definition and player achievement record SHALL include its `sport` identifier.

#### Scenario: Evaluate the initial table tennis Match Performance and Clutches catalog

- **WHEN** a player's table tennis game history is evaluated
- **THEN** the system evaluates all six initial `table_tennis` rules against the player's eligible finished games:
  - **Comeback Kid** (tiered at 1, 5, and 15): finished wins after trailing by 5 or more points
  - **Nerves of Steel** (tiered at 1, 5, and 15): finished wins in games that reached deuce
  - **Wall of Defense** (tiered at 5, 20, and 50): cumulative opponent game points saved across finished games
  - **Unstoppable Run** (tiered at 1, 5, and 15): finished games in which the player recorded a consecutive run of 6 or more points
  - **Dominant Victory** (tiered at 1, 5, and 15): finished wins holding the opponent to 4 points or fewer in an 11-point game, or 10 points or fewer in a 21-point game
  - **Clean Sheet** (one-off at 1): a finished win conceding 0 points

#### Scenario: Tag achievement metadata and responses with sport

- **WHEN** an authorized client reads achievement definitions or player achievement results
- **THEN** each item carries `sport: "table_tennis"` alongside its stable rule key, progression type, tier thresholds, current tier, progress value, and unlock metadata

### Requirement: Determine eligible game history for achievement evaluation

Achievement evaluation SHALL use all finished, non-abandoned games involving the player that remain available (excluding games hidden by pending or completed account deletion), covering both 11-point and 21-point games and opponents who are registered players or competition guests. Individual rules MAY enforce stricter eligibility criteria on top of this baseline.

#### Scenario: Count finished 11-point, 21-point, and guest games

- **WHEN** a registered player completes finished 11-point and 21-point games against both registered opponents and competition guests
- **THEN** all of those finished games contribute to baseline table tennis achievement evaluation
- **AND** competition guests themselves do not accumulate player achievement records

#### Scenario: Exclude active, abandoned, and unavailable games

- **WHEN** a player has in-progress games, abandoned games, or finished games involving an account pending deletion
- **THEN** none of those games are counted toward any achievement progress or unlock

#### Scenario: Apply rule-specific stricter criteria

- **WHEN** a rule defines stricter eligibility criteria (such as game-target-specific opponent score caps for Dominant Victory)
- **THEN** only finished games matching that rule's criteria contribute to that rule's progress

### Requirement: Recalculate achievements asynchronously in the background

The system SHALL record durable recalculation work atomically when a registered player's eligible finished game history changes (on game completion, undo/reopen, redo, or opponent account deletion) and SHALL execute achievement calculations asynchronously in a background process outside the HTTP request path. Pending recalculation work for the same `(player, sport)` SHALL be coalesced and survive process restarts.

#### Scenario: Finish a game without blocking scoring

- **WHEN** a scoring action finishes a game involving one or more registered players
- **THEN** the scoring response commits and returns without waiting for achievement evaluation to run
- **AND** durable recalculation jobs are recorded for each registered competitor in that game so the background processor updates their achievements asynchronously

#### Scenario: Coalesce rapid history updates for the same player

- **WHEN** multiple game completions or score corrections occur for the same player before the background processor finishes running
- **THEN** the system coalesces pending recalculation work for that `(player, sport)` so the player's latest committed game history is evaluated without losing updates

#### Scenario: Recover after restart or transient failure

- **WHEN** the background processor stops mid-run or encounters a transient database failure
- **THEN** unfinished recalculation work remains durable and is retried on the next worker cycle until the player's achievement state matches their committed history

### Requirement: Backfill existing history silently and revoke on history changes

The system SHALL support retroactive backfill of existing active players' game history when achievements are introduced, marking backfilled unlocks as already acknowledged so players are not flooded with notifications. Whenever a past game is undone, reopened, or excluded via account deletion, full recalculation SHALL update progress and revoke any unlocked tier or milestone that no longer qualifies.

#### Scenario: Backfill existing game history silently

- **WHEN** the rollout backfill evaluates a player who already satisfies one or more table tennis achievement tiers from prior finished games
- **THEN** those tiers and progress values are persisted with unlock timestamps
- **AND** those backfilled unlocks are marked acknowledged so they do not appear as unread unlock banners

#### Scenario: Revoke a tier after undoing a winning point

- **WHEN** an organizer undoes the winning point of a game that had pushed a player across a tier threshold (for example, from 0 to 1 deuce win)
- **THEN** background recalculation lowers the player's progress to 0 and revokes the unlocked Bronze tier

#### Scenario: Re-earn a previously revoked tier

- **WHEN** a player whose tier was revoked later finishes a qualifying game that meets the threshold again
- **THEN** background recalculation unlocks the tier with a fresh unlock timestamp and marks it unacknowledged for notification

### Requirement: Expose authenticated self and friend-only achievement reads

Achievement endpoints SHALL require an approved active player session. A player SHALL be able to read their own full achievement list (unlocked and locked items, tier, progress, and unlock dates). An accepted friend SHALL be able to read only that friend's unlocked achievements (badge, tier, and unlock date). Non-friends, pending requests, and suspended or pending-deletion accounts SHALL receive a not-found denial.

#### Scenario: Read own achievements and progress

- **WHEN** an approved signed-in player requests their own table tennis achievements
- **THEN** the API returns all registered table tennis achievements with current progress, unlocked tier (if any), next tier threshold, and unlock timestamps

#### Scenario: Read an accepted friend's unlocked achievements

- **WHEN** an approved signed-in player requests achievements for an active, approved player with whom they have an accepted friendship
- **THEN** the API returns only that friend's currently unlocked achievements with rule key, sport, unlocked tier, and unlock timestamp
- **AND** omits locked achievements, in-progress progress values, emails, and avatar keys

#### Scenario: Request achievements for a non-friend or pending request

- **WHEN** a signed-in player requests achievements for a player who is not an accepted friend (including pending incoming or outgoing requests or an unknown ID)
- **THEN** the API rejects the request with a not-found response and discloses no achievement or profile data

#### Scenario: Target account is suspended or pending deletion

- **WHEN** a signed-in friend requests achievements for a formerly accepted friend whose account is suspended or pending deletion
- **THEN** the API rejects the request with a not-found response and discloses no achievement data

### Requirement: Manage unlock notifications and acknowledgement

The system SHALL track acknowledgement state per unlocked achievement tier or milestone for each player. Unacknowledged post-rollout unlocks SHALL be retrievable by the owning player and SHALL stop appearing once acknowledged or revoked.

#### Scenario: Retrieve a newly unlocked post-rollout tier

- **WHEN** background recalculation unlocks a new tier or milestone during normal play after rollout
- **THEN** the unacknowledged unlocks endpoint returns that newly unlocked item for the owning player

#### Scenario: Acknowledge a displayed unlock notification

- **WHEN** the owning player acknowledges an unacknowledged unlock
- **THEN** the system records its acknowledgement timestamp and omits it from subsequent unacknowledged unlock reads

#### Scenario: Ignore revoked unacknowledged unlocks

- **WHEN** a newly unlocked tier is revoked by recalculation before the player acknowledges it
- **THEN** the revoked item is no longer returned as an unacknowledged unlock

### Requirement: Display achievements and unlock notifications in the web app

On Web, the player's profile area on `/players` SHALL display their table tennis achievements (unlocked and locked items, tiers, progress, and unlock dates), and accepted friend rows SHALL open a friend view showing unlocked achievements only. Unacknowledged post-rollout unlocks SHALL appear in a dismissible banner refreshed on navigation, window focus, and game completion, with all UI copy localized across all 8 supported languages.

#### Scenario: Review own achievements on web

- **WHEN** a registered player opens `/players` on web
- **THEN** their profile area displays their table tennis achievements with unlocked tiers, locked items, progress toward the next tier, and localized unlock dates, plus loading, empty, and retryable error states

#### Scenario: View an accepted friend's unlocked achievements on web

- **WHEN** a registered player selects an accepted friend from the Relationships list on `/players`
- **THEN** the web app opens that friend's unlocked achievements view showing only their unlocked badges, tiers, and unlock dates (or a localized empty state if none are unlocked)
- **AND** never displays locked achievements or in-progress counts for the friend

#### Scenario: See and dismiss an unlock banner after finishing a game on web

- **WHEN** a player finishes a qualifying game on web and background recalculation unlocks a new achievement tier
- **THEN** the web app refreshes unacknowledged unlocks and displays a dismissible notification banner naming the unlocked achievement and tier
- **AND** dismissing the banner acknowledges the unlock on the server so it does not reappear after reload

#### Scenario: Switch web language

- **WHEN** a player switches the web app language among any of the 8 supported locales (`en`, `uk`, `cs`, `sk`, `pl`, `de`, `fr`, `es`)
- **THEN** all achievement titles, rule descriptions, tier labels, progress captions, friend-view headings, and unlock banner copy render in the selected language with locale-appropriate number and date formatting
