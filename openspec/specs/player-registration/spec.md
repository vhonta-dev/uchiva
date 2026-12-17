# player-registration Specification

## Purpose

Let approved friends establish a player profile and find each other across the mobile-friendly web app and native Android app.

## Requirements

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

### Requirement: Register one player profile

An approved, signed-in account SHALL be able to register one player profile with a nonblank display name and an email matching its Cloudflare-confirmed identity through the web or native Android app. The system SHALL assign a server-generated unique UUID, store the verified email privately, and enforce one profile per normalized email. The player's own profile SHALL include that email.

#### Scenario: Registration succeeds

- **WHEN** an approved tester submits a valid display name
- **THEN** the system saves the profile with the verified email, returns it to that player, and grants access to the directory and games

#### Scenario: Submitted email differs from sign-in

- **WHEN** an approved tester submits a different email from the verified sign-in email after normalization
- **THEN** the system rejects the request without creating a player profile

#### Scenario: Registration is repeated on another client

- **WHEN** the same account signs in on another client or repeats registration
- **THEN** the system returns the existing profile and creates no duplicate

### Requirement: Shared player directory

The web app and native Android app SHALL let every signed-in, registered player browse all registered players. Directory data SHALL expose player identifiers and display names while keeping contact details private.

#### Scenario: Both testers appear across clients

- **WHEN** both testers have registered and either opens or refreshes the directory on the web app or native Android app
- **THEN** the directory shows both display names without exposing email addresses or phone numbers

### Requirement: Mobile web registration

The web app SHALL support completing sign-in and registration and browsing the player directory in Safari on iPhone.

#### Scenario: Tester registers in Safari

- **WHEN** an approved tester opens the web app in Safari on iPhone and completes registration
- **THEN** the tester can open the directory using the mobile layout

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

The iPhone app SHALL let an approved new player register with the verified sign-in identity. Registered players SHALL be able to browse the shared directory, edit their own display name, and choose, crop, replace, or remove their profile photo.

#### Scenario: An approved player registers

- **WHEN** a signed-in iPhone user with no profile completes registration
- **THEN** the service creates one Uchiva player visible in the shared directory
- **AND** opening another client with the same verified identity loads that player

#### Scenario: Edit and reload a profile

- **WHEN** a player renames themselves or saves a cropped profile photo on iPhone
- **THEN** the saved name and photo appear after reload on iPhone and other authorized clients
- **AND** a failed save preserves the previously saved profile and offers retry

#### Scenario: Remove an avatar

- **WHEN** a player removes their profile photo in the iPhone app
- **THEN** the shared directory and scoreboards use the normal fallback avatar for that player
