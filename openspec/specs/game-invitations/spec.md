# game-invitations Specification

## Purpose

Notify selected players about newly created competition games and give them a direct way to open the saved scoreboard.

## Requirements

### Requirement: Generate an invitation for each invited player

When a competition game is created through game setup or rematch, the system SHALL save one invitation per selected competitor who is a registered user (`role` is `player` or `operator`) other than the game creator, omitting `guest` competitors and the creator. Each invitation SHALL identify the saved competition and game and SHALL be visible and actionable only by its recipient.

#### Scenario: A creator starts a game for two other players

- **WHEN** a signed-in roster `operator` creates a game between two eligible registered competitors (`player` or `operator`, neither of whom is the creator)
- **THEN** each selected registered competitor receives one invitation for that game and the creator receives none

#### Scenario: A player starts a game against a roster operator

- **WHEN** a signed-in roster `player` creates a game against a roster `operator`
- **THEN** the `operator` receives one invitation for that game and the creator receives none

#### Scenario: A player or operator starts a game involving a guest

- **WHEN** a registered competitor or `operator` starts a game involving one or two `guest` competitors
- **THEN** only registered playing competitors other than the creator receive an invitation, and no invitation is created for any `guest`

#### Scenario: Game creation fails

- **WHEN** a game creation request fails without saving a game
- **THEN** no invitation is saved for that request

#### Scenario: A different player tries to read or dismiss an invitation

- **WHEN** a player requests or attempts to dismiss another player's invitation
- **THEN** the system denies access without revealing or changing the invitation

### Requirement: Present and open an invitation

Signed-in recipients SHALL see pending invitations while using desktop or mobile web or Android phone, including invitations received while away once the app returns to the foreground. Each notice SHALL provide Open game and Dismiss. Open game SHALL open the saved scoreboard, and opening or dismissing an invitation SHALL clear its pending notice across clients.

#### Scenario: An invitation arrives while a recipient browses another screen

- **WHEN** an invitation arrives while a recipient uses the web or Android phone app
- **THEN** web shows a dismissible banner and Android shows a non-blocking pop-up without navigating away automatically

#### Scenario: Open a saved invitation

- **WHEN** the recipient selects Open game
- **THEN** the client opens the scoreboard for the invitation's exact competition and game, including its saved result if the game has since finished

#### Scenario: Return after missing a notice

- **WHEN** the recipient returns to the foreground after missing a notice
- **THEN** the invitation appears if it is still pending and repeated reads do not create duplicate notices

#### Scenario: Dismiss from another device

- **WHEN** a recipient dismisses an invitation on one client
- **THEN** their other clients clear the pending notice on reconciliation

### Requirement: Hand off an invitation from a paired watch

The Wear OS companion SHALL let a recipient hand off an invitation to the paired Android phone. The phone SHALL resolve the invitation against the signed-in recipient and open the exact game through the phone app.

#### Scenario: Open a game from a paired watch

- **WHEN** a recipient chooses to open a pending invitation on the paired phone from Wear OS
- **THEN** the phone opens the corresponding scoreboard when available or offers an action to open it

#### Scenario: The paired phone cannot confirm the invitation

- **WHEN** the phone is unavailable or cannot confirm that the current player owns the invitation
- **THEN** the watch reports that it could not open the game and no protected information is shown to another account

### Requirement: Receive and act on invitations on iPhone

The iPhone app SHALL show the signed-in recipient a non-blocking invitation notice during use and surface still-pending invitations on return to the foreground. The recipient SHALL be able to open the invitation's saved scoreboard or dismiss it. Other clients SHALL clear the invitation on reconciliation.

#### Scenario: An invitation arrives during another task

- **WHEN** a recipient receives an invitation while using the iPhone app
- **THEN** the app shows Open game and Dismiss without automatically leaving the current view

#### Scenario: An invitation is no longer pending

- **WHEN** the player opens or dismisses an invitation from another client
- **THEN** the iPhone and paired Apple Watch remove the stale offer when they refresh

### Requirement: Hand off an Apple Watch invitation to iPhone

The Apple Watch SHALL let a recipient hand off a pending invitation to the paired iPhone. The iPhone SHALL verify ownership before opening the exact saved game or presenting an action to open it when the phone becomes available.

#### Scenario: Open a saved invitation on iPhone from Apple Watch

- **WHEN** the watch user selects an eligible invitation and chooses to open it on iPhone
- **THEN** the paired iPhone opens or offers to open the exact saved scoreboard, including a result if the game has since finished

#### Scenario: The paired iPhone cannot confirm the invitation

- **WHEN** the iPhone is unreachable or cannot verify that the current player owns the invitation
- **THEN** the watch reports the failed handoff and does not expose protected game details to another account

### Requirement: Supersede obsolete invitations

A signed-in recipient SHALL see at most their latest invitation. A newer invitation SHALL supersede all earlier invitations permanently. A terminal game SHALL have no pending invitation notice. Opening or dismissing the current invitation SHALL clear the notice without revealing an older invitation. Saved scoreboards SHALL remain available through their competitions.

#### Scenario: Multiple games were started for testing

- **WHEN** a player has several historical pending invitations
- **THEN** only the latest invitation can appear, provided its game is still in progress

#### Scenario: The latest invitation is dismissed or its game ends

- **WHEN** the current invitation is acknowledged or its game becomes terminal
- **THEN** no previous invitation reappears
