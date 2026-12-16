# Spec Delta

## ADDED Requirements

### Requirement: End all application sessions on account deletion

Uchiva SHALL end every application session for an account when its deletion request is accepted. Existing access credentials SHALL lose authorization immediately. Refresh and registration actions SHALL be unable to restore a pending account.

#### Scenario: An existing device resumes after acceptance

- **WHEN** another device or browser uses credentials issued to the account before the deletion request was accepted
- **THEN** authenticated requests and attempts to refresh are rejected
- **AND** the app clears the old session and its cached personal state when it learns that access has ended

#### Scenario: The paired watch reconnects

- **WHEN** Wear OS reconnects to a phone whose account was deleted or is pending deletion
- **THEN** the watch clears the old account's active game and pending actions and cannot sync those actions using another account
