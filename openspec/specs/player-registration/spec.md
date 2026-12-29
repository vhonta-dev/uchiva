# player-registration Specification

## Purpose

Let approved friends establish a player profile and find each other across the mobile-friendly web app and native Android app.

## Requirements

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

- **WHEN** a caller with a valid registration grant sends a display name and supplies a different email in the request body
- **THEN** the system uses the verified identity from the grant for registration and creates no profile for the supplied email

#### Scenario: Registration is repeated on another client

- **WHEN** the same Firebase identity signs in on another client or repeats registration with a valid grant
- **THEN** the system uses the existing profile and its saved approval state and creates no duplicate

### Requirement: Shared player directory

The web app and native phone apps SHALL let every signed-in, approved registered player browse other approved registered players. Directory data SHALL expose player identifiers and display names while keeping contact details private.

#### Scenario: Both testers appear across clients

- **WHEN** two players have registered and been approved and either opens or refreshes the directory on web, Android or iPhone
- **THEN** the directory shows both display names without exposing email addresses or phone numbers

#### Scenario: An application is pending or rejected

- **WHEN** an approved player browses the directory while another account has pending or rejected registration
- **THEN** the unapproved profile does not appear and the unapproved account cannot browse the directory

### Requirement: Mobile web registration

The web app SHALL support completing sign-in, registering an approved profile, viewing the status of an existing unapproved profile, and browsing the player directory as an approved player in Safari on iPhone.

#### Scenario: Tester registers in Safari

- **WHEN** a new player opens the web app in Safari on iPhone and completes verified registration
- **THEN** the player can immediately open the directory using the mobile layout

### Requirement: Manage a persistent player avatar

Registered players SHALL be able to upload, replace, and remove their own profile photo on web and Android phone. A successful change SHALL persist across app sessions and be visible on both clients.

#### Scenario: Player uploads or replaces a photo

- **WHEN** a registered player saves a supported photo for their own profile
- **THEN** the current photo appears on subsequent reads from either client

#### Scenario: Replacement fails

- **WHEN** a photo is invalid or the replacement cannot be saved
- **THEN** the app reports the failure and the prior avatar remains available

#### Scenario: Player removes a photo

- **WHEN** the owner removes the current photo
- **THEN** subsequent reads show the default avatar

### Requirement: Display avatars to registered players

The web and Android phone apps SHALL display avatars in the player directory, competition roster, and scoreboard. Avatar photos SHALL fill the circular frame with a centered crop. The system SHALL restrict photo reads to registered players and photo changes to the profile owner.

#### Scenario: Photo is absent or unavailable

- **WHEN** a profile has no avatar or its image fails to load
- **THEN** the app displays the player's initials

#### Scenario: Caller lacks access

- **WHEN** an unregistered caller requests a photo or a registered player attempts to change another player's avatar
- **THEN** the system denies the operation

#### Scenario: Avatar source is a portrait or landscape image

- **WHEN** the app displays an avatar from a non-square image
- **THEN** the photo fills the circular frame with the center of the image at the center of the circle

### Requirement: Edit a player display name

A registered player SHALL be able to change their own display name on web and Android phone. The saved name SHALL appear in the player's profile, the directory, and scoreboards, including on paired Wear OS, on their next successful refresh. The player's existing identity and game records SHALL stay attached to the same player ID.

#### Scenario: Rename on web or Android phone

- **WHEN** a player saves a valid name on web or Android phone
- **THEN** the client shows the saved name and subsequent reads on the other clients show it for the same player
- **AND** existing games still show the same results and scoring history for that player

#### Scenario: Save is rejected

- **WHEN** a player submits a blank name, an unregistered caller attempts a save, or a request attempts to target another player's profile
- **THEN** the system rejects the request and preserves the saved profile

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

### Requirement: Link a stable Firebase identity to an existing player

Uchiva SHALL use the dedicated Firebase UID as the stable external identity for each registered player. A first sign-in with a uniquely matching verified email can link an unlinked migrated profile. Linking SHALL be atomic and cannot replace an established UID. A different or conflicting identity requires verified owner-assisted recovery.

#### Scenario: Existing player signs in using the matching email

- **WHEN** a verified Firebase identity with a unique matching email signs in to an unlinked migrated player
- **THEN** the UID is linked to the existing player UUID and its existing approval state and data are preserved

#### Scenario: Apple supplies a private relay address

- **WHEN** an existing player signs in with an Apple relay address that does not match their legacy email
- **THEN** the app offers recovery or linking using verified control of the existing account
- **AND** the unmatched identity cannot gain access to the existing profile

#### Scenario: Another UID presents an already linked email

- **WHEN** another Firebase UID presents the normalized email of a linked player, or concurrent first sign-ins attempt competing links
- **THEN** the established one-to-one link remains authoritative and the conflicting identity cannot take over that profile

#### Scenario: One Firebase user signs in through another linked provider

- **WHEN** the player uses a second provider linked to the same Firebase UID
- **THEN** the service loads the same player even if provider email information differs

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
