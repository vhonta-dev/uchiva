# Spec Delta

## ADDED Requirements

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
