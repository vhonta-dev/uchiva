# Spec Delta

## ADDED Requirements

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
