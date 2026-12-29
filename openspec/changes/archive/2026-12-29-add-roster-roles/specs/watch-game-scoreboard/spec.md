# Spec Delta

## ADDED Requirements

### Requirement: Operate a match from a paired watch

When the signed-in wearer operates a live game (`viewerRole: "operator"`), Wear OS and Apple Watch SHALL present a dedicated operator scorecard using direct spatial taps with distinct per-side haptics instead of player-relative tap/swipe gestures. Horizontal swipes SHALL NOT score, holding anywhere SHALL undo the last eligible rally, accidental-input guards SHALL remain active, and management SHALL offer a local side-swap toggle while omitting two-watch controls.

#### Scenario: Operator scores both players on Wear OS

- **WHEN** an operator opens a live game they are scoring on Wear OS and taps the left court half, waits past the lockout, and taps the right court half
- **THEN** the watch awards one point to the left player with one short pulse, then awards one point to the right player with two short pulses
- **AND** a horizontal swipe across the live face or a tap in the center seam deadzone records no point

#### Scenario: Operator scores both players on Apple Watch

- **WHEN** an operator opens a live game they are scoring on Apple Watch and taps the top card, waits past the lockout, and taps the bottom card
- **THEN** the watch awards one point to the top player with upward tactile feedback and then one point to the bottom player with downward tactile feedback
- **AND** a horizontal swipe across the live face records no point

#### Scenario: Operator swaps table sides locally on watch

- **WHEN** an operator selects Swap sides (Wear OS) or Swap players (Apple Watch) on the management page
- **THEN** the two player halves/cards swap positions locally on the watch without a server write
- **AND** subsequent taps on each half/card credit the player currently displayed in that half/card

#### Scenario: Operator undoes the last point by holding on watch

- **WHEN** an operator holds and releases one finger on the live watch face with an eligible point displayed
- **THEN** the watch undoes that exact latest point (locally if unsent, or via server correction if saved) without awarding a point

#### Scenario: Older watch opens an operator game

- **WHEN** a watch running an earlier scoring protocol (below protocol v3) requests a snapshot for an operator-scored game
- **THEN** the paired phone rejects the snapshot with a clear message instructing the user to update Uchiva on their watch
- **AND** player-mode games remain accessible on older watches

#### Scenario: Operator views a completed match on watch

- **WHEN** an operated game finishes with a confirmed winner on Wear OS or Apple Watch
- **THEN** the watch shows the confirmed winner result and final score without triggering a personal wearer-win celebration aura, and offers Rematch on the final-score face and Finish on the management page when eligible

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

#### Scenario: Wearer has a player game against a guest

- **WHEN** a signed-in player starts a `single` game against a `guest` competitor and opens their paired watch
- **THEN** the watch offers the active game with the guest's display name and opens the normal player one-scorer scorecard

### Requirement: Offer rematch on the final-score face

Wear OS SHALL show **Rematch** beneath a confirmed winning result for the eligible game organizer, including an `operator` who scored the game. The watch SHALL submit through the paired phone and open the exact saved successor at its confirmed score. Swiping up SHALL still open the management page and its available **Finish** action.

#### Scenario: The winning point is still saving

- **WHEN** a queued point would win the game and has yet to be confirmed
- **THEN** the watch shows the displayed score while it saves and offers no Rematch action until the result is confirmed

#### Scenario: Start from the final score

- **WHEN** the organizer taps Rematch on an eligible confirmed result and creation succeeds
- **THEN** the initiating watch opens the new scoreboard immediately using its saved game reference

#### Scenario: Operator starts a rematch from Wear OS final score

- **WHEN** an operator taps Rematch on a confirmed winning result of an operated game on Wear OS
- **THEN** the watch submits the rematch through the paired phone and opens the saved successor in operator mode at 0–0

#### Scenario: Use Finish from the second page

- **WHEN** the organizer swipes up on the final-score face while Rematch is offered
- **THEN** the watch opens the management page without invoking Rematch
- **AND** the organizer can choose Finish there when eligible

#### Scenario: Confirm after a lost reply

- **WHEN** the phone disconnects before the watch learns the rematch outcome
- **THEN** the watch shows that the rematch is unconfirmed and reconciles or retries the same request on reconnect before opening the successor
- **AND** the watch never opens a game belonging to another account, source, or competition

### Requirement: Finish or follow a rematch on Apple Watch

Apple Watch SHALL offer Rematch beneath an eligible confirmed winning result and Finish on the management page when authorized, including for an `operator` who scored the game. Registered playing participants and the game's `operator` viewing the source game SHALL follow a direct successor or dismissal saved after they opened it. A deliberately reopened historical result SHALL keep its own identity.

#### Scenario: Rematch after a lost reply

- **WHEN** an organizer requests a rematch and reconnects after losing the reply
- **THEN** the watch reconciles that same request and opens only the confirmed direct successor at its current saved score

#### Scenario: Operator finishes or rematches from Apple Watch

- **WHEN** an operator taps Rematch on the final-score face or Finish on the management page of an eligible completed game on Apple Watch
- **THEN** the watch submits the action through the paired iPhone and either opens the saved successor in operator mode or returns to game offers upon confirmed dismissal

#### Scenario: Another client finishes or rematches

- **WHEN** another device saves a dismissal or starts a direct rematch while a participant or the game's operator is viewing the source result
- **THEN** the watch follows the confirmed dismissal or successor when it reconciles
- **AND** a spectator or a player reviewing an already known result can continue viewing that result
