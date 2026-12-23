# Spec Delta

## MODIFIED Requirements

### Requirement: Complete erasure in the background

Uchiva SHALL process accepted deletions in bounded, restartable background batches executed by a scheduled daily housekeeping worker outside the HTTP serving loop, keeping unrelated games available during cleanup. The request SHALL remain pending while required app-managed deletion, including associated Firebase identity removal, is incomplete. Retries SHALL resume unfinished work and preserve the integrity of unrelated records.

#### Scenario: Remove data associated with the account

- **WHEN** the scheduled housekeeping worker runs and completes a queued deletion
- **THEN** active storage contains no remaining email, profile, personal aliases if present, avatar files or references, sessions or registration grants, friendship or roster links, invitations, push subscriptions, approval records containing personal data, or identifiable match and game history associated with the account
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
