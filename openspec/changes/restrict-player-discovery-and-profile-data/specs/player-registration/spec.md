# Spec Delta

## ADDED Requirements

### Requirement: Limit player data in non-admin responses

Non-admin Uchiva API responses SHALL omit other players' email addresses. Only verified self-account flows (session bootstrap, registration or approval status, self-profile reads and updates, self-service photo updates, and verified account deletion) and authorized owner administration SHALL include a verified email address. Player records in API responses SHALL omit photo bytes, URLs, versions, and storage keys. Authorized photo reads SHALL use a dedicated image endpoint.

#### Scenario: An app retrieves its own account

- **WHEN** a caller bootstraps a session, checks registration or approval status, loads or edits their own profile, changes their own photo, or opens verified account deletion
- **THEN** the account or registration response includes the caller's own verified email and omits photo information

#### Scenario: A caller renews a session

- **WHEN** a caller renews their session
- **THEN** the renewal returns session credentials or expiration details, and the caller can retrieve their verified email through their self-profile

#### Scenario: A viewer reads other players in context

- **WHEN** a caller reads a player list, search result, friendship, competition roster, scoreboard, invitation, or statistics response containing another player
- **THEN** the response contains only the player identity and fields needed for that workflow, omitting email addresses and photo information regardless of friendship or game access

#### Scenario: The owner reviews player accounts

- **WHEN** the authorized owner opens the moderation API
- **THEN** the owner can still see the verified email needed for moderation
- **AND** other players' emails never appear on regular app routes

### Requirement: Find eligible players by display name

Approved registered players SHALL be able to search for other approved active players by display name from web, Android phone, and iPhone. Uchiva SHALL provide no general player listing outside authorized owner administration. Search SHALL return only player IDs and display names, cap results at 20, and expose no total or continuation.

#### Scenario: Player searches by a Unicode name

- **WHEN** an approved player enters a name fragment with Ukrainian or Czech characters
- **THEN** canonically equivalent spellings match regardless of letter case and displayed names retain their original spelling
- **AND** a single-character query can only match an entire single-character name

#### Scenario: Player opens or clears the search

- **WHEN** the query is blank or absent
- **THEN** the apps show no global results and the API does not provide a list

#### Scenario: Search matches several accounts

- **WHEN** multiple active players match, including players who share a display name
- **THEN** up to 20 results are returned in stable order, with distinct player IDs
- **AND** the caller, suspended or otherwise unapproved accounts, players pending deletion, and competition guests are absent

#### Scenario: Caller exceeds the search rate limit

- **WHEN** an approved player exceeds their search quota across sessions
- **THEN** the request returns a rate-limit error with a retry time and no results

### Requirement: Scope the player list

`GET /api/players` SHALL return only the approved caller and their active, approved accepted friends. It SHALL preserve the `players` response array and include only player IDs and display names. The response SHALL be private and non-storable.

#### Scenario: A player opens roster selection

- **WHEN** an approved player requests the player list
- **THEN** the response includes their own entry for roster creation and the entries for their active, approved accepted friends
- **AND** pending requests, unrelated players, suspended or otherwise unapproved accounts, players pending deletion, and guests are absent

## MODIFIED Requirements

### Requirement: Private sign-in

The system SHALL verify identity through Uchiva's dedicated Firebase project using Google or Apple. Access to private player and game data SHALL require an approved registered player and a valid Uchiva session. Verified new identities SHALL be able to register without an invitation. The owner SHALL retain control of later approval decisions.

#### Scenario: Approved tester signs in

- **WHEN** an approved player signs in on web, Android or iPhone
- **THEN** the app opens their existing profile and normal application navigation

#### Scenario: Access checks fail

- **WHEN** a caller without a valid application session or an approved registered profile requests player search or games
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
- **AND** their existing photo, competitions, matches, rallies, results, and statistics remain available subject to the applicable permissions

### Requirement: Register one player profile

A verified new Firebase identity SHALL be able to register one automatically approved profile with a nonblank display name through web, Android, or iPhone. The system SHALL assign a server-generated unique UUID, obtain the verified email from the verified identity, store it privately, and enforce unique normalized email and Firebase UID.

#### Scenario: Registration succeeds

- **WHEN** a verified new player submits a valid display name
- **THEN** the system uses the verified identity to save an approved profile and establishes a registered-player session in the registration response

#### Scenario: Submitted email differs from sign-in

- **WHEN** a registration request attempts to supply a contact email
- **THEN** the system rejects the request without creating or changing a profile

#### Scenario: Registration is repeated on another client

- **WHEN** the same Firebase identity signs in on another client or repeats registration with a valid grant
- **THEN** the system uses the existing profile and its saved approval state and creates no duplicate

### Requirement: Mobile web registration

The web app SHALL support completing sign-in, registering an approved profile, viewing the status of an existing unapproved profile, and using player name search as an approved player in Safari on iPhone.

#### Scenario: Tester registers in Safari

- **WHEN** a new player opens the web app in Safari on iPhone and completes verified registration
- **THEN** the player can immediately search for other players using the mobile layout

### Requirement: Manage a persistent player avatar

Approved players SHALL be able to upload, replace, and remove their own profile photo on web, Android phone, and iPhone. The saved photo SHALL persist across app sessions and be available to the player and their accepted friends.

#### Scenario: Player uploads or replaces a photo

- **WHEN** a player saves a supported photo for their own profile
- **THEN** the latest photo appears on subsequent authorized reads from any supported client

#### Scenario: Replacement fails

- **WHEN** a photo is invalid or the replacement cannot be saved
- **THEN** the app reports the failure and the prior avatar remains available to eligible viewers

#### Scenario: Player removes a photo

- **WHEN** the player removes their current photo
- **THEN** subsequent reads show the default avatar

### Requirement: Display avatars to registered players

Web and native phone apps SHALL display photo avatars on profiles, accepted-friend lists, competition rosters, and scoreboards for eligible viewers. Only an approved active player and their approved active accepted friends SHALL be able to read the photo. The API SHALL check access on each image request, and only the player themselves SHALL be able to change their photo.

#### Scenario: Photo is absent or unavailable

- **WHEN** a profile has no avatar, the viewer lacks access, or the image fails to load
- **THEN** the app displays the player's initials or a default symbol

#### Scenario: Caller lacks access

- **WHEN** an unregistered caller, non-friend, or player with a pending friendship requests a photo, or a registered player attempts to change another player's avatar
- **THEN** the system denies the operation
- **AND** a denied read returns no image, redirect to an image, or cache validation that authorizes reuse

#### Scenario: Avatar source is a portrait or landscape image

- **WHEN** the app displays an avatar from a non-square image
- **THEN** the photo fills the circular frame with the center of the image at the center of the circle

#### Scenario: Two approved players accept a friendship

- **WHEN** either player next retrieves the other's photo through the dedicated image endpoint after acceptance
- **THEN** the server permits the read and returns the current image when one is saved

#### Scenario: Photo access ends

- **WHEN** the friendship is no longer accepted or either account is no longer approved and active
- **THEN** subsequent image requests are denied and updated clients discard the image when they next refresh the view or relationship

#### Scenario: Game access differs from photo access

- **WHEN** a non-friend sees a player while participating in, organizing, moderating, or spectating a game
- **THEN** they can see permitted game data while the other player's avatar shows initials or a default symbol

### Requirement: Edit a player display name

A registered player SHALL be able to change their own display name on web and Android phone. The saved name SHALL appear in the player's profile, name search, friendship list, and scoreboards, including on paired Wear OS, on their next successful refresh. The player's existing identity and game records SHALL stay attached to the same player ID.

#### Scenario: Rename on web or Android phone

- **WHEN** a player saves a valid name on web or Android phone
- **THEN** the client shows the saved name and subsequent reads on the other clients show it for the same player
- **AND** existing games still show the same results and scoring history for that player

#### Scenario: Save is rejected

- **WHEN** a player submits a blank name, an unregistered caller attempts a save, or a request attempts to target another player's profile
- **THEN** the system rejects the request and preserves the saved profile

### Requirement: Register and manage a player profile on iPhone

The iPhone app SHALL let a verified new player register an approved profile with the verified sign-in identity and let returning unapproved players view their account status. Approved registered players SHALL be able to search by player name, edit their own display name, and choose, crop, replace, or remove their profile photo.

#### Scenario: An approved player registers

- **WHEN** a verified iPhone user with no profile completes registration
- **THEN** the app opens the registered-player experience and the player becomes eligible for name search
- **AND** opening another client with the same verified identity loads that player

#### Scenario: Edit and reload a profile

- **WHEN** a player renames themselves or saves a cropped profile photo on iPhone
- **THEN** the saved name or photo appears after reload on iPhone and other authorized clients
- **AND** a failed save preserves the previously saved profile and offers retry

#### Scenario: Remove an avatar

- **WHEN** a player removes their profile photo in the iPhone app
- **THEN** subsequent reads from the player or their accepted friends show the default avatar

## REMOVED Requirements

### Requirement: Shared player directory

**Reason**: Downloading the directory exposes the population of registered players to any approved account.

**Migration**: Use authenticated display-name search and the viewer's own scoped relationship and competition data. The existing list route is limited to the caller and eligible accepted friends.
