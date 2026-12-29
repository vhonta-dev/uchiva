# application-sessions Specification

## Purpose

Let registered players stay signed in across app restarts while Uchiva controls renewal, expiry, and sign-out.

## Requirements

### Requirement: Issue time-limited application credentials

Uchiva SHALL issue signed JWT access tokens with a one-hour lifetime, bounded by the current session's expiry, and a revocable refresh token. The refresh credential SHALL expire seven days after the session is established. Renewing access SHALL preserve that deadline.

#### Scenario: An access token expires within the session window

- **WHEN** a signed-in client presents its current refresh token before the seven-day deadline
- **THEN** Uchiva issues a fresh access token without requiring interactive sign-in or extending the session deadline

#### Scenario: The session reaches its deadline

- **WHEN** a client attempts to use or renew the session at or after its seven-day deadline
- **THEN** Uchiva denies access and requires sign-in

### Requirement: Restore sessions securely across client restarts

The Android phone and web apps SHALL retain the refresh credential across restarts in platform-protected storage and use it to restore access without an interactive prompt. Web SHALL keep the refresh credential inaccessible to page scripts. A temporary connectivity failure SHALL leave a retryable session.

#### Scenario: Return after closing the app or browser

- **WHEN** a player reopens Android or web with a valid saved refresh credential
- **THEN** the app restores access without opening the sign-in flow

#### Scenario: Renewal is temporarily unavailable

- **WHEN** renewal fails because of a temporary network or service error
- **THEN** the client preserves the saved credential and offers retry

#### Scenario: Credential rotation moved the session forward

- **WHEN** the server completed renewal but the client missed the response
- **THEN** retrying the same renewal within the recovery window restores the current session without creating a second session

### Requirement: End an application session

Uchiva SHALL revoke the current device or browser session on successful sign-out and deny further API requests or new live subscriptions from it. Revocation SHALL also prevent renewal. An existing live connection SHALL end within its bounded lease.

#### Scenario: A player signs out on one device

- **WHEN** the player signs out online on one Android device or from one browser session
- **THEN** that session can no longer read protected data or renew access, while other independently established sessions remain usable

#### Scenario: A signed-out client reopens

- **WHEN** the client reopens after sign-out
- **THEN** the app requires an explicit sign-in and clears the previous player's private UI state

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

### Requirement: End all application sessions on account deletion

Uchiva SHALL end every application session for an account when its deletion request is accepted. Existing access credentials SHALL lose authorization immediately. Refresh and registration actions SHALL be unable to restore a pending account.

#### Scenario: An existing device resumes after acceptance

- **WHEN** another device or browser uses credentials issued to the account before the deletion request was accepted
- **THEN** authenticated requests and attempts to refresh are rejected
- **AND** the app clears the old session and its cached personal state when it learns that access has ended

#### Scenario: The paired watch reconnects

- **WHEN** Wear OS reconnects to a phone whose account was deleted or is pending deletion
- **THEN** the watch clears the old account's active game and pending actions and cannot sync those actions using another account

### Requirement: Establish and restore a private iPhone session

The iPhone app SHALL use Firebase Google and Sign in with Apple through the corresponding system authentication interfaces. An approved player SHALL gain access to their existing account or the registration flow. A canceled or denied sign-in SHALL leave the app signed out. A valid session SHALL restore after a restart and renew within its existing session window.

#### Scenario: An existing player signs in

- **WHEN** an approved player signs in through the iPhone app using their linked identity
- **THEN** the app opens the same Uchiva player profile and data as the player's other clients

#### Scenario: A session needs renewal

- **WHEN** the iPhone restarts or the application access credential expires within the allowed session window
- **THEN** the app restores or renews that session and continues as the same player
- **AND** a temporarily unavailable renewal offers retry, while an expired or revoked session requires sign-in

### Requirement: End iPhone and paired watch access together

The iPhone SHALL let the player sign out and initiate account deletion from inside the app. When the iPhone learns its session ended or its account changed, paired watch access under that session SHALL end on the watch's next successful contact with the iPhone.

#### Scenario: Sign out locally

- **WHEN** the player signs out from iPhone
- **THEN** the iPhone clears private state for that session and the paired watch clears its old offers, selected game, and pending actions when it learns of sign-out
- **AND** the player's other signed-in devices retain their own sessions

#### Scenario: Initiate deletion from iPhone

- **WHEN** a signed-in player chooses Delete account
- **THEN** the app takes the player directly to the existing ownership-verification and deletion flow
- **AND** after revocation is reported, the phone clears private state and the watch cannot send queued work under that account on reconnect

#### Scenario: Another player signs in on the paired iPhone

- **WHEN** an Apple Watch reconnects after the iPhone changes accounts
- **THEN** the watch presents only the current player's offers and cannot send an earlier player's commands under the new account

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

### Requirement: Prune expired session and readiness records during housekeeping

Uchiva SHALL prune expired or revoked application sessions, consumed refresh tokens, expired registration grants, expired session recovery challenges, expired deletion tombstones, and expired watch readiness rows during scheduled housekeeping while preserving active sessions and recent replay-detection windows.

#### Scenario: Scheduled housekeeping runs with expired credentials

- **WHEN** the daily housekeeping worker runs after sessions, registration grants, recovery challenges, or tombstones have passed their expiry and retention grace windows
- **THEN** the worker removes those expired records in bounded batches without interrupting active user sessions or revoking valid refresh chains
