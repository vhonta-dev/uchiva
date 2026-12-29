# Spec Delta

## ADDED Requirements

### Requirement: Limit player data in non-admin responses

Non-admin Uchiva API responses SHALL omit player email addresses, player photo bytes, and photo references. The only API access to verified player email SHALL be through authorized owner administration. The API SHALL retire the former avatar read and upload routes.

#### Scenario: An app retrieves its own account

- **WHEN** a caller bootstraps or renews a session, checks registration or approval status, loads or edits a profile, or opens verified account deletion
- **THEN** the response gives the information needed to complete the flow without including an email address or photo information

#### Scenario: A viewer reads other players in context

- **WHEN** a caller reads a search result, friendship, competition roster, scoreboard, invitation, or statistics response containing another player
- **THEN** the response contains only the player identity and fields needed for that workflow, regardless of friendship or game access

#### Scenario: A client requests a retired photo URL

- **WHEN** any caller requests a former player photo URL, including with a previously valid conditional request
- **THEN** the server returns no image, redirect, or cache validation that authorizes reuse of the image

#### Scenario: The owner reviews player accounts

- **WHEN** the authorized owner opens the moderation API
- **THEN** the owner can still see the verified email needed for moderation
- **AND** the same account receives no email fields through a regular app route

### Requirement: Remove a previously saved player photo

An approved player SHALL be able to request removal of their own previously stored photo from the profile. The action SHALL be safe to repeat and give the same successful outcome if the photo is already absent.

#### Scenario: A player removes an existing photo

- **WHEN** a player requests removal from their own profile
- **THEN** Uchiva clears the profile's stored photo reference and queues the object for private cleanup
- **AND** the response contains no photo bytes or reference

#### Scenario: A caller attempts to remove someone else's photo

- **WHEN** a caller tries to target another player's photo through the self-service removal flow
- **THEN** the operation cannot change the other player's profile or photo

### Requirement: Represent players with initials

Web and native phone apps SHALL represent player avatars using initials or a default symbol on player, roster, and scoreboard surfaces.

#### Scenario: A player had a saved profile photo

- **WHEN** an app displays an avatar for a player who previously uploaded a profile photo
- **THEN** it shows the initials or default symbol used for any player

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
- **AND** their existing competitions, matches, rallies, results, and statistics are still available subject to the same permissions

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

The iPhone app SHALL let a verified new player register an approved profile with the verified sign-in identity and let returning unapproved players view their account status. Approved registered players SHALL be able to search by player name, edit their own display name, and remove their previously stored photo.

#### Scenario: An approved player registers

- **WHEN** a verified iPhone user with no profile completes registration
- **THEN** the app opens the registered-player experience and the player becomes eligible for name search
- **AND** opening another client with the same verified identity loads that player

#### Scenario: Edit and reload a profile

- **WHEN** a player renames themselves on iPhone
- **THEN** the saved name appears after reload on iPhone and other authorized clients
- **AND** a failed save preserves the previously saved name and offers retry

#### Scenario: Remove an avatar

- **WHEN** a player requests removal of their previously stored photo in the iPhone app
- **THEN** the photo is removed according to the self-service profile removal contract

## REMOVED Requirements

### Requirement: Shared player directory

**Reason**: Downloading the directory exposes the population of registered players to any approved account.

**Migration**: Use authenticated display-name search and the viewer's own scoped relationship and competition data.

### Requirement: Manage a persistent player avatar

**Reason**: Standard app surfaces use initials or a default symbol and retire photo distribution and uploads.

**Migration**: Players may request removal of a previously stored photo from their own profile.

### Requirement: Display avatars to registered players

**Reason**: The photo delivery and display paths are retired.

**Migration**: Display initials or the default symbol under the new avatar representation requirement.
