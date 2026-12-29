## MODIFIED Requirements

### Requirement: Private sign-in

The system SHALL verify identity through Uchiva's dedicated Firebase project using Google or Apple. Access to private player and game data SHALL require an approved registered player and a valid Uchiva session. Verified new identities SHALL be able to register without an invitation. The owner SHALL retain control of later approval decisions.

#### Scenario: Approved tester signs in

- **WHEN** an approved player signs in on web, Android or iPhone
- **THEN** the app opens their existing profile and normal application navigation

#### Scenario: Access checks fail

- **WHEN** a caller without a valid application session or an approved registered profile requests the directory or games
- **THEN** the system denies access to that data

#### Scenario: Cloudflare approval is removed during an application session

- **WHEN** a former Cloudflare Access approval is removed after the migration
- **THEN** Uchiva evaluates access using the linked Firebase identity, current Uchiva approval and valid application session

#### Scenario: Uchiva approval is removed during an application session

- **WHEN** the owner suspends a previously approved player
- **THEN** that player cannot establish or renew an application session and existing sessions lose authorization

#### Scenario: An existing player signs in after the rebrand

- **WHEN** a migrated player signs in with their verified linked identity or completes verified first-time linking
- **THEN** the app opens the same player profile without requiring new registration
- **AND** the player's existing avatar, competitions, matches, rallies, results, and statistics are still available subject to the same permissions

### Requirement: Register one player profile

A verified new Firebase identity SHALL be able to register one player profile with a nonblank display name and its verified email through web, Android or iPhone. The system SHALL assign a server-generated unique UUID, privately store the verified email, enforce unique normalized email and Firebase UID, and approve the new profile automatically. The player's own registration flow SHALL include that email.

#### Scenario: Registration succeeds

- **WHEN** a verified new player submits a valid display name
- **THEN** the system saves an approved profile with its verified email and establishes a registered-player session in the registration response

#### Scenario: Submitted email differs from sign-in

- **WHEN** an authenticated applicant submits a different email from the verified sign-in email after normalization
- **THEN** the system rejects the request without creating a player profile

#### Scenario: Registration is repeated on another client

- **WHEN** the same Firebase identity signs in on another client or repeats registration with a valid grant
- **THEN** the system uses the existing profile and its saved approval state and creates no duplicate

### Requirement: Mobile web registration

The web app SHALL support completing sign-in, registering an approved profile, viewing the status of an existing unapproved profile, and browsing the player directory as an approved player in Safari on iPhone.

#### Scenario: Tester registers in Safari

- **WHEN** a new player opens the web app in Safari on iPhone and completes verified registration
- **THEN** the player can immediately open the directory using the mobile layout

### Requirement: Register and manage a player profile on iPhone

The iPhone app SHALL let a verified new player register an approved profile with the verified sign-in identity and let returning unapproved players view their account status. Approved registered players SHALL be able to browse the shared directory, edit their own display name, and choose, crop, replace, or remove their profile photo.

#### Scenario: An approved player registers

- **WHEN** a verified iPhone user with no profile completes registration
- **THEN** the app opens the registered-player experience and the service makes one Uchiva player visible in the shared directory
- **AND** opening another client with the same verified identity loads that player

#### Scenario: Edit and reload a profile

- **WHEN** a player renames themselves or saves a cropped profile photo on iPhone
- **THEN** the saved name and photo appear after reload on iPhone and other authorized clients
- **AND** a failed save preserves the previously saved profile and offers retry

#### Scenario: Remove an avatar

- **WHEN** a player removes their profile photo in the iPhone app
- **THEN** the shared directory and scoreboards use the normal fallback avatar for that player

### Requirement: Administer player approval

Uchiva SHALL provide an authenticated web administration page restricted to the explicitly authorized owner identity. It SHALL show registered accounts, including any existing pending profiles, with verified emails and display names. The owner SHALL be able to approve or reject pending accounts, suspend approved accounts, and reinstate suspended or rejected accounts. The backend SHALL enforce every administration action and retain attributable approval decisions.

#### Scenario: Owner approves a pending player

- **WHEN** the authenticated owner approves an existing pending profile
- **THEN** the approval is persisted and the player can establish an application session from each supported client

#### Scenario: Owner rejects or suspends an account

- **WHEN** the authenticated owner rejects a pending request or suspends an approved player, including an automatically approved player
- **THEN** that account is denied private access until explicitly approved again
- **AND** existing saved game records remain intact

#### Scenario: A regular player accesses the administration API

- **WHEN** a non-owner attempts to enumerate pending users, access private applicant emails or change approval status, including by making a direct API request
- **THEN** the server denies the request without modifying approval or exposing applicant information

#### Scenario: An applicant tries to bypass approval

- **WHEN** a pending, rejected or suspended account repeats registration, changes provider for the same Firebase identity, signs in from a different client or presents an old grant
- **THEN** the stored account approval status remains authoritative and private access remains denied
