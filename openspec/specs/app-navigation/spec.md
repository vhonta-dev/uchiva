# app-navigation Specification

## Purpose

Provide registered players with top-level navigation to competitions and the player directory.

## Requirements

### Requirement: Navigate between competitions and players

Web SHALL offer a mobile tab bar (and mobile menu on non-tabbed screens) and a desktop/tablet sidebar for Competitions, Players, and Profile. Android SHALL offer Competitions, Players, and Profile in bottom navigation or a rail with contextual top-bar back navigation. Signed-in tabbed screens SHALL place settings and account actions in Profile without a top-bar account icon. Courtside Lock SHALL suppress navigation and back actions until unlocked.

#### Scenario: Navigate on a phone

- **WHEN** a registered player uses the mobile web tab bar or Android phone bottom navigation bar
- **THEN** the app opens Competitions, Players, or Profile without a top-bar account menu icon, and Profile exposes Language, Privacy policy, Delete account, and confirmed Sign out
- **AND** opening a detail or Head-to-Head Stats screen on Android shows contextual back navigation in the top app bar and restores the previous screen on back

#### Scenario: Navigate on desktop web

- **WHEN** a registered player uses the web app at desktop or landscape tablet width
- **THEN** Competitions, Players, and Profile are visible in a sidebar and the link for the current section is identified

#### Scenario: Dismiss the web menu with a keyboard

- **WHEN** a keyboard user opens the mobile web navigation menu and presses Escape
- **THEN** the menu closes and focus returns to its trigger

#### Scenario: Suppress navigation while Courtside Lock is active on web or Android

- **WHEN** a scorer enables Courtside Lock on a `courtside` scoreboard on web or Android phone or tablet
- **THEN** top-level navigation menus, sidebars, tab bars, and back navigation (including Android system back) are disabled until the user completes the hold-to-unlock gesture

### Requirement: Navigate the native iPhone app

The native Apple app SHALL run on iPhone and iPad with Competitions, Players, and Profile in main tab navigation, placing settings, privacy, account deletion, and confirmed sign out in Profile without a top-bar account icon. Players SHALL return from unlocked scoreboards or Head-to-Head Stats to the source view; Courtside Lock SHALL suppress bars and back-swipe until unlocked.

#### Scenario: Move between phone destinations

- **WHEN** a signed-in player opens the main navigation on iPhone or iPad
- **THEN** the player can reach Competitions, Players, and Profile from the tab bar with no top-left account menu icon, and can reach Language, Live Activities, Privacy policy, Delete account, and confirmed Sign out from Profile

#### Scenario: Return from the scoreboard

- **WHEN** a player returns from an unlocked scoreboard opened from a competition or Head-to-Head Stats
- **THEN** the app restores the source view and its relevant selection

#### Scenario: Suppress navigation while Courtside Lock is active on iPhone or iPad

- **WHEN** a scorer enables Courtside Lock on a `courtside` scoreboard on iPhone or iPad
- **THEN** the navigation bar, tab bar, and back-swipe gesture are hidden or disabled until the user completes the hold-to-unlock gesture
