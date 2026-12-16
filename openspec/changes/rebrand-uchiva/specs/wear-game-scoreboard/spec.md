# Wear Game Scoreboard

## ADDED Requirements

### Requirement: Pair the Uchiva phone and watch installations

The Android phone and Wear OS apps SHALL use the same `dev.vhonta.uchiva` application ID and compatible signing certificates. Paired scoring SHALL work between the new installations with their existing supported Data Layer behaviors.

#### Scenario: An existing player installs Uchiva on both devices

- **WHEN** the player installs the matching Uchiva APKs on the paired phone and watch and signs in on the phone
- **THEN** the watch discovers the phone and opens the authorized saved game
- **AND** touch and voice scoring still reach the same saved game and the watch retains its notification and Ongoing Activity behavior

#### Scenario: Only one device has installed Uchiva

- **WHEN** the phone and watch run different application identities
- **THEN** Uchiva does not discover the other installation as its matching app or submit a score through it
- **AND** the app provides its normal unavailable-pair behavior until a matching installation is reachable
