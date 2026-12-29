# Spec Delta

## MODIFIED Requirements

### Requirement: Navigate between competitions and players

Web SHALL offer an accessible hamburger menu at mobile widths and a persistent sidebar at desktop and landscape tablet widths. Android phones SHALL offer Competitions, Players, and Stats in bottom navigation, contextual titles and back navigation in a Material top app bar, and account actions in a discoverable menu. On web and Android, Courtside Lock SHALL hide navigation and disable back actions until the scorer unlocks the scoreboard.

#### Scenario: Navigate on a phone

- **WHEN** a registered player opens the mobile web navigation menu or uses the Android phone bottom navigation bar and top app bar account menu
- **THEN** the app opens Competitions, Players, or the Android Stats destination and exposes Sign out, Delete account, and privacy actions
- **AND** opening a detail screen on Android shows contextual back navigation in the top app bar and restores the previous screen on back

#### Scenario: Navigate on desktop web

- **WHEN** a registered player uses the application at desktop or landscape tablet width
- **THEN** navigation destinations are visible in a sidebar and the link for the current section is identified

#### Scenario: Dismiss the web menu with a keyboard

- **WHEN** a keyboard user opens the mobile web navigation menu and presses Escape
- **THEN** the menu closes and focus returns to its trigger

#### Scenario: Suppress navigation while Courtside Lock is active on web or Android

- **WHEN** a scorer enables Courtside Lock on a `courtside` scoreboard on web or Android phone or tablet
- **THEN** top-level navigation menus, sidebars, and back navigation (including Android system back) are disabled until the user completes the hold-to-unlock gesture
