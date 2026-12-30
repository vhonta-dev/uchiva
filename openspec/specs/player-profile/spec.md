# player-profile Specification

## Purpose

Give registered players a dedicated Profile destination across web, Android phone, and iPhone/iPad for managing their identity, reviewing overall table tennis statistics and friends, and accessing app settings and account actions.

## Requirements

### Requirement: Display player identity and profile editing

Web, Android phone, and iPhone/iPad SHALL provide a dedicated Profile screen displaying the signed-in player's avatar, display name, and localized `"Table tennis"` subtitle. Activating the top-bar `Edit` action or the profile identity card SHALL open profile editing for display name and avatar management. Own-profile editing SHALL reside in Profile rather than the Players screen.

#### Scenario: Open profile editing from Profile

- **WHEN** an approved registered player activates `Edit` or taps their profile identity card on web, Android phone, or iPhone/iPad
- **THEN** the app opens the profile editor where the player can rename themselves or upload, crop, replace, or remove their profile photo
- **AND** saving updates the Profile identity card and other authorized views on refresh

#### Scenario: Open Players after profile editing moves

- **WHEN** an approved registered player opens the Players destination on web, Android phone, or iPhone/iPad
- **THEN** the Players screen shows friends, pending requests, and player search without duplicating the player's own profile editor

### Requirement: Serve overall personal table tennis statistics

The backend SHALL provide an authenticated personal statistics summary endpoint for every approved registered player without requiring an extra paid entitlement. The summary SHALL count all finished games the player participated in across competitions, including games against competition guests, while excluding in-progress, abandoned, and deleted games.

#### Scenario: Player has finished games against registered players and guests

- **WHEN** an approved player with finished games against both registered players and competition guests requests their profile statistics summary
- **THEN** the backend returns total wins, losses, finished game count, win rate, current win or loss streak, and up to the five newest finished game outcomes (`W` or `L`) across all those finished games
- **AND** in-progress, abandoned, and deleted games are excluded

#### Scenario: Player has no finished games

- **WHEN** an approved player with zero finished games requests their profile statistics summary
- **THEN** the backend returns zero wins, zero losses, zero finished games, a null win rate, a null current streak, and an empty recent form list

#### Scenario: Unauthenticated or unapproved caller requests summary

- **WHEN** a caller without a valid approved registered-player session requests the profile statistics summary
- **THEN** the backend denies access without exposing any game data

### Requirement: Display overall table tennis statistics on Profile

Web, Android phone, and iPhone/iPad SHALL render a localized `"Table tennis statistics"` card on Profile showing `Wins`, `Losses`, `Win rate`, `Current streak`, and `Recent form` (up to five outcomes) without an Achievements block. `Win rate` SHALL show a rounded percentage from one or more finished games and `—` at zero games. `Current streak` SHALL show either consecutive wins or consecutive losses and `—` at zero games.

#### Scenario: View statistics with finished games

- **WHEN** an approved player with finished games opens Profile
- **THEN** the statistics card displays their wins, losses, rounded win rate, current win or loss streak, and up to five recent `W`/`L` outcome badges
- **AND** no achievements block is rendered on the Profile screen

#### Scenario: View statistics with zero finished games

- **WHEN** an approved player with zero finished games opens Profile
- **THEN** the statistics card displays `0` wins, `0` losses, `—` for win rate, `—` for current streak, and an empty recent form state

#### Scenario: Statistics request fails

- **WHEN** fetching the player's personal statistics fails
- **THEN** the Profile screen shows a retryable error state in the statistics section without losing the identity card or friends preview

### Requirement: Show accepted-friends preview on Profile

Web, Android phone, and iPhone/iPad SHALL render a `Friends` preview section on Profile showing accepted friends only, with a `See all (N)` action showing the total accepted-friend count. The preview SHALL list up to two accepted friends and display overlapping avatars with `+<N> other friends` when more than two exist. Pending friend requests SHALL remain in Players.

#### Scenario: Player has more than two accepted friends

- **WHEN** an approved player with more than two accepted friends opens Profile
- **THEN** the Friends section shows `See all (N)`, two accepted friend rows, and a summary row showing overlapping avatars and `+<N-2> other friends`
- **AND** tapping `See all (N)` or the `+<N-2> other friends` row navigates to the Players tab

#### Scenario: Player has one or two accepted friends

- **WHEN** an approved player with one or two accepted friends opens Profile
- **THEN** the Friends section shows `See all (N)` and each accepted friend row without an overflow summary row

#### Scenario: Player has no accepted friends

- **WHEN** an approved player with zero accepted friends opens Profile
- **THEN** the Friends section shows an empty state with an action that navigates to the Players tab to find friends
- **AND** any pending incoming or outgoing requests remain managed in Players

### Requirement: Manage app settings and account actions from Profile

Web, Android phone, and iPhone/iPad SHALL show grouped `Settings` and `Account` sections plus a destructive `Sign out` button below `Friends` on Profile, replacing the top-bar account icon on signed-in tabbed screens. `Settings` SHALL include Language and platform options (Live Activities on iPhone; Switch-hands alerts and owner admin on web). `Account` SHALL include Privacy policy and Delete account. `Sign out` SHALL require confirmation.

#### Scenario: Change app settings from Profile

- **WHEN** a registered player opens Profile on web, Android phone, or iPhone/iPad and updates Language or a platform setting (Live Activities on iPhone or Switch-hands alerts on web)
- **THEN** the updated preference takes effect immediately without requiring a top-bar account menu

#### Scenario: Open Privacy policy or Delete account from Profile

- **WHEN** a registered player activates Privacy policy or Delete account in the Account section of Profile
- **THEN** the client opens the corresponding privacy or account-deletion destination

#### Scenario: Confirm or cancel Sign out from Profile

- **WHEN** a registered player activates Sign out at the bottom of Profile
- **THEN** the app presents a confirmation dialog before ending the session
- **AND** canceling keeps the player signed in, while confirming signs out and clears active player state
