# Spec Delta

## ADDED Requirements

### Requirement: Restrict visibility of a competition game

Uchiva SHALL let an approved viewer read a live or saved game if they are the Uchiva owner, a playing competitor, or the current game organizer. Other approved viewers SHALL qualify only if the game has at least one registered competitor and they have a currently accepted direct friendship with every registered competitor. Pending requests, indirect friendships, and competition roster roles alone SHALL grant no game access.

#### Scenario: An unrelated or partly connected viewer opens a game

- **WHEN** a spectator opens a game between two registered competitors and has an accepted friendship with at most one of them
- **THEN** the game is absent from that viewer's lists and direct requests return the same unavailable result as for a missing game
- **AND** a pending request to either competitor does not change that result

#### Scenario: A spectator befriends both competitors

- **WHEN** the final required friend request is accepted
- **THEN** the spectator can open both live and saved games between those competitors on their next refresh
- **AND** the friendship grants no scoring or management action

#### Scenario: Non-friends play or score a game together

- **WHEN** two registered competitors who are not friends play a game organized by another registered user
- **THEN** the competitors and the current game organizer can open the game, including its saved result
- **AND** a former game organizer who hands off scoring loses that role's access unless another eligibility condition applies

#### Scenario: One or both competitors are guests

- **WHEN** a spectator is an accepted friend of the only registered competitor in a game against a guest
- **THEN** they can view that game
- **AND** a game played by two guests is visible only to its current game organizer and the approved Uchiva owner

#### Scenario: The Uchiva owner reviews games

- **WHEN** the approved Uchiva owner browses competitions or opens a game link on web, Android phone, or iPhone/iPad
- **THEN** they can see every saved and live game regardless of friendship or roster membership
- **AND** playing, scoring, and competition management actions still require their existing permissions

### Requirement: Filter competition reads for each viewer

Competition lists and detail SHALL expose a competition only to the Uchiva owner, its organizer, its registered roster members, or a viewer who can see at least one of its games. All returned game entries, scoreboard snapshots, and related game links SHALL satisfy the game visibility rule. Direct reads of hidden competitions and games SHALL return the same result as missing resources.

#### Scenario: A visible competition has a mixture of games

- **WHEN** a roster member opens an open or ended competition containing their own game, a game between two accepted friends, and a game they cannot view
- **THEN** they see the first two games and no entry or link for the hidden game
- **AND** an administrator opening the same competition sees all three

#### Scenario: A game links to a hidden game

- **WHEN** a viewer can see a game whose source or successor rematch is hidden from them
- **THEN** the response omits the hidden game's identifier and the client does not link to or follow it

#### Scenario: A client opens a saved link after losing access

- **WHEN** a previously authorized viewer refreshes a hidden competition or game on web, Android phone, or iPhone/iPad
- **THEN** the app shows an unavailable state and stops displaying the previous details for that selection

### Requirement: Authorize live updates and game actions for the viewer

Uchiva SHALL authorize live competition subscriptions and game-specific responses for the current viewer. A change that affects only hidden game data SHALL send no update to an unauthorized viewer. Game-specific actions SHALL require visibility as well as their existing action permissions. Responses to permitted competition actions SHALL contain only visible games.

#### Scenario: A hidden game changes in a visible competition

- **WHEN** a point or rematch is saved only for a game hidden from a subscriber
- **THEN** live updates do not identify the game or announce its change to that subscriber
- **AND** visible game changes still arrive on a healthy live connection without waiting for a fallback poll

#### Scenario: A live viewer loses access

- **WHEN** a subscriber loses access to a game or the competition
- **THEN** the service stops notifying them about inaccessible changes and lets the client reconcile its display without revealing hidden game data
- **AND** a subsequent attempt to subscribe to a hidden competition gets the missing-resource response

#### Scenario: A viewer attempts to act on a hidden game

- **WHEN** a caller targets a hidden game in a scoring, takeover, correction, abandon, dismissal, or rematch request
- **THEN** the server returns the same result as for a missing game without changing it

#### Scenario: A competition organizer ends a competition

- **WHEN** a competition organizer ends a competition containing games they cannot see
- **THEN** all in-progress games are closed under the existing rules and the response exposes only games the organizer can view

## MODIFIED Requirements

### Requirement: Show competition wins on the roster

Web, Android, and iPhone/iPad competition detail SHALL show every roster member (`player`, `operator`, and `guest`) with the number of game wins visible to the viewer in that competition, including zero, marking `operator` members with an Operator badge and `guest` members with a Guest badge. Each visible finished game SHALL count once for its winner, including finished rematches.

#### Scenario: View a roster with mixed game results

- **WHEN** a player opens a competition with a visible finished game, a visible finished rematch, an active game, and an abandoned game
- **THEN** each visible finished game contributes one win to its saved winner, active and abandoned games contribute zero, and players with no visible wins display zero
- **AND** the same totals appear when the competition is ended and reopened for viewing

#### Scenario: View a roster containing players, operators, and guests

- **WHEN** a viewer opens a competition whose roster has registered players, playing operators, and guests
- **THEN** every roster member displays their visible competition win total (including zero), operators show an Operator badge, and guests show a Guest badge

#### Scenario: Undo or redo a winning point

- **WHEN** the organizer undoes a winning point and later redoes it
- **THEN** viewers who can see the game see the roster remove and restore that game's win as the updated saved results arrive

#### Scenario: View another competition

- **WHEN** a roster member also won games in a different competition
- **THEN** those games are excluded from the displayed total

#### Scenario: Some finished games are hidden

- **WHEN** a competition includes finished games that the current viewer cannot open
- **THEN** the hidden games contribute no wins to that viewer's list or detail responses
- **AND** the approved Uchiva owner sees all saved wins in that competition

### Requirement: Promote to or step down from operator role

In a visible open competition, an approved registered viewer or roster `player` SHALL be able to enable the `operator` role from web, Android, or iPhone/iPad. An `operator` not scoring another pair's live game SHALL be able to step down. Operators with played games in that competition SHALL become `player` and keep their games, wins, and any live game they are playing. Operators with no played games SHALL leave the roster. Each transition SHALL advance the competition revision.

#### Scenario: A non-roster viewer joins an open competition as an operator

- **WHEN** an approved registered viewer not on a visible open competition's roster selects Join as operator
- **THEN** the backend adds them to the roster with role `operator`, advances the competition revision, and enables them to both play games and operate games for other competitors
- **AND** joining does not grant access to existing games they could not view as a spectator

#### Scenario: An existing roster player enables operator permissions

- **WHEN** a roster `player` on an open competition enables the operator role
- **THEN** the backend updates their roster role to `operator`, advances the competition revision, and lets them start games or take over visible games for other pairs while preserving their win history and playing eligibility

#### Scenario: An operator who has played games steps down

- **WHEN** an `operator` who has already played at least one game (finished, abandoned, or in-progress) in an open competition and is not operating another pair's live game selects Leave operator role
- **THEN** the backend updates their roster role to `player`, advances the competition revision, preserves all played games and win counts, and keeps any live game they are playing themselves active

#### Scenario: An operator who has never played steps down

- **WHEN** an `operator` with no played games in an open competition and no live operated match for other competitors selects Leave operator role
- **THEN** the backend removes their roster entry and advances the competition revision

#### Scenario: An operator attempts to step down while operating another pair's live game

- **WHEN** an `operator` who is currently the active scorer of an in-progress game between two other competitors attempts to leave the operator role
- **THEN** the backend rejects the request until that game ends or another eligible scorer takes over

#### Scenario: Already an operator or competition ended

- **WHEN** a user who already holds role `operator` requests joining as operator, or any caller requests promoting or stepping down on an ended competition they can view
- **THEN** the backend rejects the request without changing the roster

#### Scenario: A viewer tries to join a hidden competition

- **WHEN** an approved account submits Join as operator for a competition they cannot view
- **THEN** the backend returns the missing-resource response without adding them to the roster
