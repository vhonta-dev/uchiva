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

The production web and Android phone apps SHALL establish application sessions on `https://uchiva.vhonta.dev` through the existing Cloudflare Access approval flow. Android SHALL use the Managed OAuth resource `https://uchiva.vhonta.dev/api/session/access` and return to Uchiva at `dev.vhonta.uchiva:/oauth/callback`.

#### Scenario: An existing web player opens the new origin

- **WHEN** a player opens Uchiva with only a session from the former web origin
- **THEN** Uchiva prompts the player to sign in and issues a new application session after Access approves the sign-in

#### Scenario: An approved phone user signs in to the new app

- **WHEN** a player installs the Uchiva phone app and completes the authorization-code flow with PKCE for the Uchiva resource
- **THEN** the browser returns to Uchiva through the new callback
- **AND** the app can bootstrap its session and access protected data for the signed-in registered player

#### Scenario: A sign-in request fails validation

- **WHEN** the bootstrap receives an invalid, expired, wrong-issuer, or wrong-audience Access assertion, or Android receives a callback that fails its callback or state checks
- **THEN** the request cannot establish a session or grant access to protected data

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

The iPhone app SHALL use Uchiva's private sign-in with the system authentication interface. An approved player SHALL gain access to their existing account or the registration flow. A canceled or denied sign-in SHALL leave the app signed out. A valid session SHALL restore after a restart and renew within its existing session window.

#### Scenario: An existing player signs in

- **WHEN** an approved player signs in through the iPhone app using their existing identity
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
