# Player Registration

## MODIFIED Requirements

### Requirement: Private sign-in

The system SHALL require Cloudflare-confirmed approval and verified identity to establish a new Uchiva session. It SHALL require a registered profile and a valid Uchiva session for player and game data. Removing Cloudflare approval SHALL prevent a new sign-in. Existing sessions SHALL continue to follow Uchiva's expiry and revocation rules.

#### Scenario: Approved tester signs in

- **WHEN** an approved tester signs in on the web app or native Android app
- **THEN** the app opens registration if the account has no profile, or opens the app with its existing profile

#### Scenario: Access checks fail

- **WHEN** a caller without a valid application session or an approved account without a profile requests the directory or games
- **THEN** the system denies access to that data

#### Scenario: Cloudflare approval is removed during an application session

- **WHEN** a player loses Cloudflare approval after Uchiva has established their session
- **THEN** the player cannot establish a new session through Cloudflare
- **AND** the existing session continues until Uchiva expires or revokes it

#### Scenario: An existing player signs in after the rebrand

- **WHEN** an approved player signs in on the Uchiva web origin or phone app with the same verified identity as before
- **THEN** the app opens the same player profile without requiring new registration
- **AND** the player's existing avatar, competitions, matches, rallies, results, and statistics are still available subject to the same permissions
