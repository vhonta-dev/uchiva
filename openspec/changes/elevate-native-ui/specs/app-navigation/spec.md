# Spec Delta

## MODIFIED Requirements

### Requirement: Navigate between competitions and players

The web app SHALL provide an accessible hamburger menu at mobile widths and a persistent sidebar at desktop widths linking to Competitions and Players. The Android phone app SHALL give signed-in players access to Competitions, Players, and Stats from its native bottom navigation bar, use a Material top app bar for contextual titles and back navigation, and expose account actions from a discoverable account menu.

#### Scenario: Navigate on a phone

- **WHEN** a registered player opens the mobile web navigation menu or uses the Android phone bottom navigation bar and top app bar account menu
- **THEN** the app opens Competitions, Players, or the Android Stats destination and exposes Sign out, Delete account, and privacy actions
- **AND** opening a detail screen on Android shows contextual back navigation in the top app bar and restores the previous screen on back

#### Scenario: Navigate on desktop web

- **WHEN** a registered player uses the application at desktop width
- **THEN** both destinations are visible in a sidebar and the link for the current section is identified

#### Scenario: Dismiss the web menu with a keyboard

- **WHEN** a keyboard user opens the mobile web navigation menu and presses Escape
- **THEN** the menu closes and focus returns to its trigger
