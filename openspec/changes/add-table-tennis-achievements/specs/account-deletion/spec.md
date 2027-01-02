# Spec Delta

## ADDED Requirements

### Requirement: Recalculate opponent achievements when deletion is recorded

When an account deletion request or restore reconciliation hides a player's finished games from active availability, Uchiva SHALL durably enqueue asynchronous achievement recalculation for registered opponents who shared finished games with that player so achievements derived from excluded games are updated or revoked.

#### Scenario: Queue opponent achievement recalculation when deletion is recorded

- **WHEN** an account deletion request is recorded for a player who has finished games against registered opponents
- **THEN** durable achievement recalculation jobs are queued for those affected registered opponents so their achievements reflect the excluded games asynchronously

#### Scenario: Restore reconciliation hides games again

- **WHEN** restore reconciliation re-records a previously accepted deletion for a player with finished games against registered opponents
- **THEN** affected registered opponents are queued for asynchronous achievement recalculation before traffic relies on stale unlocked tiers

## MODIFIED Requirements

### Requirement: Complete erasure in the background

Uchiva SHALL process accepted deletions in bounded, restartable background batches executed by a scheduled daily housekeeping worker outside the HTTP serving loop, keeping unrelated games available during cleanup. The request SHALL remain pending while required app-managed deletion, including associated Firebase identity removal, is incomplete. Retries SHALL resume unfinished work and preserve the integrity of unrelated records.

#### Scenario: Remove data associated with the account

- **WHEN** the scheduled housekeeping worker runs and completes a queued deletion
- **THEN** active storage contains no remaining email, profile, personal aliases if present, avatar files or references, sessions or registration grants, friendship or roster links, invitations, push subscriptions, approval records containing personal data, player achievement records, queued achievement recalculation jobs, or identifiable match and game history associated with the account
- **AND** the associated Firebase user and its Uchiva-specific credentials are removed
- **AND** unrelated accounts and their matches remain usable

#### Scenario: Storage fails partway through deletion

- **WHEN** deletion has committed database work and the avatar store, Firebase administration, or housekeeping worker fails
- **THEN** the account remains unavailable and the next scheduled or manual worker run finishes remaining work before marking the request complete

#### Scenario: An unrelated game is live

- **WHEN** another authorized player records points or starts an eligible rematch while cleanup runs
- **THEN** the actions follow the normal scoring and confirmation flow without blocking on a global write lock, and their game history remains intact

#### Scenario: Firebase removal is retried

- **WHEN** Firebase account removal succeeded but the processor lost the response or stopped before marking the job complete
- **THEN** the next worker attempt confirms that the originally recorded UID is absent and completes the remaining work without deleting a different identity
