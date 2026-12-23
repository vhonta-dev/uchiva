# data-continuity Specification

## Purpose

Preserve Uchiva players' saved data and relationship integrity through changes to production storage and recovery operations.

## Requirements

### Requirement: Preserve saved application data across storage migration

Uchiva SHALL preserve all existing player IDs, profiles, avatar references, friendships, competitions, rosters, game IDs, scores, statuses, revisions, command and rally history, rematch links, serve and scoring modes, action IDs, and invitation ordering during the move to production PostgreSQL and GCS.

#### Scenario: An existing player returns after migration

- **WHEN** an existing player signs in with the linked verified identity on a supported client
- **THEN** the same player profile and previously authorized history, statistics, avatars, and relationships are available

#### Scenario: A previously saved point is retried

- **WHEN** a client retries a migrated game's recorded action using the original action ID after authorization
- **THEN** the system recognizes the recorded action and preserves the saved score and history

#### Scenario: An invitation or active game predates migration

- **WHEN** an authorized client queries the player's active game or most recent eligible invitation
- **THEN** the stored state and invitation ordering agree with the final source snapshot

### Requirement: Verify a consistent authoritative cutover

Uchiva SHALL suspend source mutations and scheduled deletion before taking the final export. The destination SHALL be validated against that snapshot and referenced objects before accepting production writes. Source snapshots SHALL be protected and retained for the approved recovery period.

#### Scenario: An import succeeds

- **WHEN** the destination has matching durable records, references and object contents, valid constraints and verified representative application reads
- **THEN** maintainers can enable production writes on the destination

#### Scenario: Migration is interrupted or a validation fails

- **WHEN** any required record, relationship or avatar differs or the import fails partway
- **THEN** maintainers can restart the import from the same protected consistent snapshot and keep production writes suspended until the discrepancy is resolved

#### Scenario: A rollback is needed after enabling destination writes

- **WHEN** a release needs recovery after the destination has accepted mutations
- **THEN** recovery preserves those mutations or explicitly reconciles them before making a previous storage system authoritative

### Requirement: Maintain accepted deletion across storage recovery

Uchiva SHALL preserve pending account deletion requests and their remaining work during migration and reconcile accepted deletions during recovery before making restored records available.

#### Scenario: A deletion is pending at cutover

- **WHEN** a deletion request is present in the final source snapshot
- **THEN** the migrated account remains unavailable and background processing resumes the outstanding database and avatar cleanup

#### Scenario: A backup predates an accepted deletion

- **WHEN** the service restores a backup containing records for an account whose deletion was accepted after that backup
- **THEN** the restored account remains unavailable and required deletion is reapplied before affected data is served
