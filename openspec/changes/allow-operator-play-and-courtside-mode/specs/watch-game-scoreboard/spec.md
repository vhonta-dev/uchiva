# Spec Delta

## ADDED Requirements

### Requirement: Isolate watch scoring from courtside games

Paired Android and iPhone bridges SHALL NOT publish watch hints or remember `courtside` games, and SHALL keep relaying watch traffic for non-`courtside` games concurrently while the phone displays a `courtside` scoreboard. Under watch protocol `v4`, watches SHALL render any directly opened `courtside` snapshot read-only (`canScore: false`) with a courtside notice; watches below protocol `v4` SHALL receive a clear rejection message.

#### Scenario: Operator plays on watch while a guest scores a courtside match on the paired phone

- **WHEN** a playing `operator` is scoring their own `single` or `two-watch` game on Wear OS or Apple Watch and starts a `courtside` game for two other competitors on their paired phone
- **THEN** the phone does not overwrite the remembered watch game or push a watch hint for the `courtside` game
- **AND** points tapped on the operator's watch continue relaying through the paired phone to the operator's own game while the guest taps points for the `courtside` game on the phone screen

#### Scenario: Protocol v4 watch opens a courtside game directly

- **WHEN** a Wear OS or Apple Watch running protocol `v4` opens a `courtside` game (for example, via a saved game invitation)
- **THEN** the watch displays the live score read-only with a `Scored courtside` notice, disables gesture scoring, omits watch scoring-mode switches, and omits watch takeover

#### Scenario: Older watch opens a courtside game

- **WHEN** a watch running protocol below `v4` requests a snapshot for a `courtside` game
- **THEN** the paired phone rejects the snapshot with `"This game is scored on a courtside device."` without crashing watch decoding
- **AND** `single` and `two-watch` games remain accessible on older watches

## MODIFIED Requirements

### Requirement: Discover active games from the server

Both paired watch platforms SHALL discover the signed-in wearer's authorized non-`courtside` live games via the paired phone and server, including played games and non-`courtside` operated games (`creatorId`), while excluding all `courtside` games. Operated non-`courtside` games SHALL show an **Operating** indicator and both competitor names alongside their score. Discovery SHALL prioritize active games over remembered references and historical invitations.

#### Scenario: A watch opens after a game was created elsewhere

- **WHEN** the paired phone is signed in and the wearer has an active non-`courtside` game created from web or another client
- **THEN** the watch presents Resume game even if the invitation was dismissed or the paired phone remembers an abandoned game

#### Scenario: Watch discovers only the operator's own game when a courtside game runs concurrently

- **WHEN** a playing `operator` is playing Game 1 (`single` or `two-watch`) and also created Game 2 in `courtside` mode for two other competitors
- **THEN** `GET /api/competitions/active-games` returns Game 1 and omits Game 2
- **AND** opening Wear OS or Apple Watch offers Game 1 directly without cluttering offers with Game 2

#### Scenario: Watch discovers a live non-courtside game the wearer is operating

- **WHEN** a signed-in user starts or takes over a `single`-mode game as an `operator` for two other competitors and opens their paired Wear OS or Apple Watch app
- **THEN** the watch offers that live game under an Operating badge showing both competitor names and the current score
- **AND** selecting it opens the operator watch scorecard directly

#### Scenario: Playing operator has a player game against a registered opponent or guest

- **WHEN** a roster `operator` starts their own `single` or `two-watch` game against a registered opponent or a `guest` and opens their paired watch
- **THEN** the watch offers that active game in player mode (`viewerRole: "player"`) rather than operator mode

#### Scenario: The selected game ends

- **WHEN** a selected game's saved result becomes terminal
- **THEN** the watch presents the result and an explicit path to current games
- **AND** opening game selection checks for active games without reoffering stale historical game references as active

#### Scenario: An existing account has multiple live games

- **WHEN** an account has overlapping non-`courtside` saved live games (for example, playing one `single` game and operating another `single` game)
- **THEN** the watch offers the identifiable games so the wearer can choose one and resolve the others

#### Scenario: An earlier score change is pending

- **WHEN** the watch discovers a different active game while an action for a prior game is uncertain
- **THEN** pending actions retain their original game and account identities and are reconciled independently
