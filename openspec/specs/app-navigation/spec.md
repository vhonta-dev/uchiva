# app-navigation Specification

## Purpose

Provide registered players with top-level navigation to competitions and the player directory.

## Requirements

### Requirement: Navigate between competitions and players

The web app SHALL provide an accessible hamburger menu at mobile widths and a persistent sidebar at desktop widths. The Android phone app SHALL provide a labeled hamburger menu. These controls SHALL be available to registered players and link to Competitions and Players. The Android phone menu SHALL also link to Stats.

#### Scenario: Navigate on a phone

- **WHEN** a registered player opens the mobile web or Android phone navigation menu and selects Players, Competitions, or the Android Stats destination
- **THEN** the app opens that destination and closes the menu

#### Scenario: Navigate on desktop web

- **WHEN** a registered player uses the application at desktop width
- **THEN** both destinations are visible in a sidebar and the link for the current section is identified

#### Scenario: Dismiss the web menu with a keyboard

- **WHEN** a keyboard user opens the mobile web navigation menu and presses Escape
- **THEN** the menu closes and focus returns to its trigger

### Requirement: Navigate the native iPhone app

The iPhone app SHALL give signed-in players access to Competitions, Stats, and Players from its main navigation. Account and privacy actions SHALL be discoverable from the app. A player SHALL be able to return from a scoreboard to the competition or Stats view that opened it.

#### Scenario: Move between phone destinations

- **WHEN** a signed-in player opens the main navigation on iPhone
- **THEN** the player can reach Competitions, Stats, Players, Sign out, Delete account, and the privacy policy

#### Scenario: Return from the scoreboard

- **WHEN** a player returns from a scoreboard opened from a competition or Stats
- **THEN** the app restores the source view and its relevant selection
