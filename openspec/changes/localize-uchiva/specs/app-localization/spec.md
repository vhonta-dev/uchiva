# Spec Delta

## Purpose

Make Uchiva's web, phone, and watch workflows usable in the player's preferred supported language, with an in-app flag picker to switch languages on demand.

## ADDED Requirements

### Requirement: Select an app language

Uchiva SHALL support English, Ukrainian, Czech, Slovak, Polish, German, French, and Spanish on web, Android phone, Wear OS, iPhone, and Apple Watch. Every client SHALL provide an in-app language picker with a flag for each language (using the UK flag for English) to switch to any supported language or restore browser or platform default matching. Uchiva SHALL use English when no supported language matches.

#### Scenario: Browser prefers a supported regional variant

- **WHEN** a player first opens the web app with Czech (Czechia) or Slovak (Slovakia) as their highest-ranked supported browser language
- **THEN** the app renders in that language and declares it as the document language

#### Scenario: Player changes the language using the flag picker

- **WHEN** a player opens the language picker on the sign-in screen, dashboard, or native app settings and selects Ukrainian, Polish, German, French, Spanish, Slovak, Czech, or English (with the UK flag)
- **THEN** the app switches to the selected language immediately and persists that choice locally across visits or launches
- **AND** selecting the automatic browser/system default restores preference matching

#### Scenario: Platform language changes

- **WHEN** a native app without a local override next opens or resumes after a supported platform language change
- **THEN** its interface uses that language and the saved account and game remain available

#### Scenario: Device uses an unsupported language

- **WHEN** no supported language matches the browser or device preferences
- **THEN** the app renders its English copy

### Requirement: Translate first-party app workflows

Uchiva SHALL translate its own visible and accessible text in sign-in, registration, account deletion, navigation, profile and player flows, administration, competition setup, scoring, results, history, statistics, and recovery flows on the clients that provide them. It SHALL preserve the text of user-entered names and other user-authored data.

#### Scenario: A player completes an end-to-end match

- **WHEN** a player registers, opens a competition, scores, corrects a point, and reviews the result on a localized app
- **THEN** first-party controls, labels, statuses, and accessibility text use the selected language
- **AND** player, guest, and competition names appear as saved

#### Scenario: Data includes dates, numbers, or counts

- **WHEN** a localized app displays a date, percentage, duration, or quantity with a label
- **THEN** the presentation follows the applicable language and regional conventions, including plural forms

### Requirement: Render background and paired-device messages locally

Uchiva SHALL localize Web Push, Live Activity, and paired-watch messages at the surface that displays them. It SHALL use the displaying device or browser's language preference for first-party text and offer a localized generic message for an unrecognized failure.

#### Scenario: Phone and watch use different languages

- **WHEN** a Czech phone and Ukrainian watch open the same game and a score correction or save error reaches both
- **THEN** each shows its own language and both still refer to the same saved game and score

#### Scenario: Browser receives an alert with no app tab open

- **WHEN** a browser with Ukrainian selected receives a switch-hands or scorer-takeover notification
- **THEN** the notification uses Ukrainian and opens the same game link when selected

#### Scenario: The iPhone renders a Live Activity

- **WHEN** an iPhone set to Czech displays a live score on its Lock Screen or Dynamic Island
- **THEN** first-party scoring labels use Czech and the scores and names match the active game

#### Scenario: An older peer sends an unfamiliar error

- **WHEN** an app receives a failure it cannot map to a known localized condition
- **THEN** it displays a brief generic message in the active app language
