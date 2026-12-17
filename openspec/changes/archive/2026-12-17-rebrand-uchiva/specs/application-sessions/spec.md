# Application Sessions

## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Issue time-limited application credentials

Uchiva SHALL issue signed JWT access tokens with a one-hour lifetime, bounded by the current session's expiry, and a revocable refresh token. The refresh credential SHALL expire seven days after the session is established. Renewing access SHALL preserve that deadline.

#### Scenario: An access token expires within the session window

- **WHEN** a signed-in client presents its current refresh token before the seven-day deadline
- **THEN** Uchiva issues a fresh access token without requiring interactive sign-in or extending the session deadline

#### Scenario: The session reaches its deadline

- **WHEN** a client attempts to use or renew the session at or after its seven-day deadline
- **THEN** Uchiva denies access and requires sign-in

### Requirement: End an application session

Uchiva SHALL revoke the current device or browser session on successful sign-out and deny further API requests or new live subscriptions from it. Revocation SHALL also prevent renewal. An existing live connection SHALL end within its bounded lease.

#### Scenario: A player signs out on one device

- **WHEN** the player signs out online on one Android device or from one browser session
- **THEN** that session can no longer read protected data or renew access, while other independently established sessions remain usable

#### Scenario: A signed-out client reopens

- **WHEN** the client reopens after sign-out
- **THEN** the app requires an explicit sign-in and clears the previous player's private UI state
