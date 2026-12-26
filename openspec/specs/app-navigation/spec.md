# app-navigation Specification

## Purpose

Provide registered players with top-level navigation to competitions and the player directory.

## Requirements

### Requirement: Navigate between competitions and players

The web app SHALL provide an accessible hamburger menu at mobile widths and a persistent sidebar at desktop and landscape tablet widths. The Android app SHALL provide a labeled navigation menu (adapting to tablet layouts) linking to Competitions, Players, and Stats. When Courtside Lock is active on web or Android, navigation chrome and back navigation SHALL be suppressed until the user completes the hold-to-unlock gesture.

#### Scenario: Navigate on a phone

- **WHEN** a registered player opens the mobile web or Android phone navigation menu and selects Players, Competitions, or the Android Stats destination
- **THEN** the app opens that destination and closes the menu

#### Scenario: Navigate on desktop web

- **WHEN** a registered player uses the web application at desktop or landscape tablet width
- **THEN** navigation destinations are visible in a sidebar and the link for the current section is identified

#### Scenario: Suppress navigation while Courtside Lock is active on web or Android

- **WHEN** a scorer enables Courtside Lock on a `courtside` scoreboard on web or Android phone or tablet
- **THEN** top-level navigation menus, sidebars, and back navigation (including Android system back) are disabled until the user completes the hold-to-unlock gesture

#### Scenario: Dismiss the web menu with a keyboard

- **WHEN** a keyboard user opens the mobile web navigation menu and presses Escape
- **THEN** the menu closes and focus returns to its trigger

### Requirement: Navigate the native iPhone app

The native Apple app SHALL run on both iPhone and iPad and give signed-in players access to Competitions, Stats, and Players from its main navigation, with account and privacy actions discoverable from the app. A player SHALL be able to return from an unlocked scoreboard to its source view; while Courtside Lock is active, navigation bars, tab bars, and back-swipe gestures SHALL be suppressed until unlocked.

#### Scenario: Move between phone destinations

- **WHEN** a signed-in player opens the main navigation on iPhone or iPad
- **THEN** the player can reach Competitions, Stats, Players, Sign out, Delete account, and the privacy policy

#### Scenario: Return from the scoreboard

- **WHEN** a player returns from an unlocked scoreboard opened from a competition or Stats
- **THEN** the app restores the source view and its relevant selection

#### Scenario: Suppress navigation while Courtside Lock is active on iPhone or iPad

- **WHEN** a scorer enables Courtside Lock on a `courtside` scoreboard on iPhone or iPad
- **THEN** the navigation bar, tab bar, and back-swipe gesture are hidden or disabled until the user completes the hold-to-unlock gesture
