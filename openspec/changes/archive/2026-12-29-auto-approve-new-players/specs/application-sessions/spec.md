## MODIFIED Requirements

### Requirement: Restrict session establishment and renewal to approved accounts

Uchiva SHALL check its current account approval and deletion state when issuing, renewing or authorizing application credentials. A verified identity without a profile or with an unapproved profile SHALL have access to its own registration, account status and account deletion flow.

#### Scenario: A new player completes registration

- **WHEN** a verified new player registers with a valid registration grant and display name
- **THEN** the service consumes that grant and returns an application session with secure cookies for web or bearer credentials for Android and iPhone
- **AND** the session authorizes normal registered-player requests

#### Scenario: An applicant awaits approval

- **WHEN** the verified identity of an existing pending, rejected or suspended account attempts to establish a registered-player session
- **THEN** the service returns the account's saved approval status and grants no player or game access

#### Scenario: Approval is revoked after sign-in

- **WHEN** the owner suspends an approved account with existing sessions
- **THEN** those sessions can no longer authorize requests or renew
- **AND** existing live connections terminate within their bounded lease

#### Scenario: A player signs out after using Firebase

- **WHEN** the player successfully signs out of a device or browser
- **THEN** the Uchiva session is revoked and the client clears the Firebase sign-in state used to establish it
- **AND** independently signed-in devices retain their own sessions
