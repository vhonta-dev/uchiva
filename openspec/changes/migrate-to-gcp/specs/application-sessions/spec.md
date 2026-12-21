# Spec Delta

## MODIFIED Requirements

### Requirement: Establish sessions on the Uchiva origin

The production web and Android phone apps SHALL establish application sessions on `https://uchiva.vhonta.dev` after Google or Apple sign-in through the dedicated Uchiva Firebase Authentication project. Uchiva SHALL verify Firebase identity and approve access before issuing a registered-player session. Web SHALL use the provisioned branded authentication domain and secure same-origin application cookies.

#### Scenario: An existing web player opens the new origin

- **WHEN** a player opens Uchiva with only legacy Cloudflare or pre-migration application credentials
- **THEN** Uchiva prompts the player to sign in and issues a new application session after verifying the linked approved identity

#### Scenario: An approved phone user signs in to the new app

- **WHEN** a player completes Google or Apple sign-in using the registered Android client and Uchiva verifies the resulting Firebase ID token
- **THEN** the app receives an application session and can access protected data for the signed-in registered player

#### Scenario: A sign-in request fails validation

- **WHEN** bootstrap receives a missing, invalid, expired, revoked, wrong-issuer or wrong-audience Firebase assertion, an unverified identity, or the client receives an invalid provider callback
- **THEN** the request cannot establish a session or grant access to protected data

#### Scenario: A player cancels sign-in

- **WHEN** the player cancels social sign-in in the web or Android client
- **THEN** the client remains signed out and can retry interactively

#### Scenario: A browser signs in with restrictive storage settings

- **WHEN** a player completes an approved provider flow in a supported desktop or mobile browser including Safari
- **THEN** the browser establishes the same-origin application session and restores the requested Uchiva page

### Requirement: Establish and restore a private iPhone session

The iPhone app SHALL use Firebase Google and Sign in with Apple through the corresponding system authentication interfaces. An approved player SHALL gain access to their existing account or the registration flow. A canceled or denied sign-in SHALL leave the app signed out. A valid session SHALL restore after a restart and renew within its existing session window.

#### Scenario: An existing player signs in

- **WHEN** an approved player signs in through the iPhone app using their linked identity
- **THEN** the app opens the same Uchiva player profile and data as the player's other clients

#### Scenario: A session needs renewal

- **WHEN** the iPhone restarts or the application access credential expires within the allowed session window
- **THEN** the app restores or renews that session and continues as the same player
- **AND** a temporarily unavailable renewal offers retry, while an expired or revoked session requires sign-in

## ADDED Requirements

### Requirement: Replace legacy sign-in credentials at cutover

The migrated service SHALL require one fresh Firebase sign-in before establishing a new Uchiva application session. Legacy Cloudflare assertions, forwarded identity headers, application sessions, recovery tokens, registration grants, and watch readiness records SHALL confer no access after cutover.

#### Scenario: A previously signed-in client returns after migration

- **WHEN** the old access or refresh credential is presented to the migrated service
- **THEN** it cannot authorize a request or renewal
- **AND** the updated client clears the expired private session and offers Firebase sign-in

#### Scenario: A watch reconnects after fresh sign-in

- **WHEN** a paired watch learns that its phone's session ended or changed scope during the migration
- **THEN** readiness and offers are established under the newly authorized phone session and earlier queued actions cannot be sent under a different scope

### Requirement: Restrict session establishment and renewal to approved accounts

Uchiva SHALL check its current account approval and deletion state when issuing, renewing or authorizing application credentials. A verified identity awaiting approval SHALL have access to its own registration, approval status and account deletion flow.

#### Scenario: An applicant awaits approval

- **WHEN** an authenticated new applicant attempts to establish a registered-player session
- **THEN** the service returns the applicant's approval status and grants no player or game access

#### Scenario: Approval is revoked after sign-in

- **WHEN** the owner suspends an approved account with existing sessions
- **THEN** those sessions can no longer authorize requests or renew
- **AND** existing live connections terminate within their bounded lease

#### Scenario: A player signs out after using Firebase

- **WHEN** the player successfully signs out of a device or browser
- **THEN** the Uchiva session is revoked and the client clears the Firebase sign-in state used to establish it
- **AND** independently signed-in devices retain their own sessions
