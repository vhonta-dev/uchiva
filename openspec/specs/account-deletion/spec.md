# account-deletion Specification

## Purpose

Give Uchiva players a verified way to request permanent account deletion even after uninstalling the app, and complete that request through recoverable background processing.

## Requirements

### Requirement: Offer discoverable account deletion

Uchiva SHALL provide a **Delete account** entry in the Android account controls and a public web page that names Uchiva and prominently offers account deletion. The web flow SHALL work without the installed app and explain what will be deleted, when processing begins, and how to get help.

#### Scenario: Start from Android

- **WHEN** a signed-in player chooses **Delete account** in the Android app
- **THEN** the app opens the browser deletion flow, where the player can verify ownership and confirm

#### Scenario: Start after uninstalling

- **WHEN** a former player opens the public deletion URL without an app installation or web session
- **THEN** the page loads and offers browser sign-in and a monitored support route if sign-in is unavailable

### Requirement: Verify ownership and record a deletion request

Uchiva SHALL require verified control of the target account through fresh Firebase authentication or assisted ownership verification and explicit confirmation before accepting deletion. The accepted request SHALL target the specific existing player and associated Firebase UID, when present, and be recorded durably. While pending, the account SHALL be unavailable for new activity or re-registration.

#### Scenario: Confirm after sign-in or assisted verification

- **WHEN** the current account owner confirms the consequences, using the browser authentication flow or after support verifies ownership
- **THEN** Uchiva records the request and communicates that deletion is pending

#### Scenario: Attempt to delete another person's account

- **WHEN** a caller supplies someone else's account identifier, or a request lacks proof of ownership or confirmation
- **THEN** no deletion job is created for that account

#### Scenario: Submit the same verified request again

- **WHEN** a verified request is retried or concurrent copies are received for the same account
- **THEN** at most one deletion job performs work and the retry cannot target a newly registered account

#### Scenario: An unapproved applicant requests deletion

- **WHEN** an authenticated pending or rejected applicant or a Firebase user without a player profile confirms deletion
- **THEN** Uchiva accepts a verified deletion request for that account without requiring approval or a registered-player session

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

### Requirement: Explain backup and provider handling

Uchiva SHALL describe verified retention and deletion practices for live data, backups, logs, GCS recovery retention and Firebase identity records in its privacy disclosures. A restore SHALL be reconciled with accepted deletions before affected records become accessible again.

#### Scenario: Prepare the disclosure for testers

- **WHEN** the privacy policy is prepared for approval
- **THEN** the policy stays labeled Draft until the privacy contact, effective date, and actual retention and deletion terms are confirmed

#### Scenario: Deletion removes the Uchiva Firebase identity

- **WHEN** an account owner reads the deletion policy
- **THEN** it explains removal of the Uchiva account and Firebase user, the separate Google or Apple provider accounts, the actual backup and object recovery retention, and the available support route
