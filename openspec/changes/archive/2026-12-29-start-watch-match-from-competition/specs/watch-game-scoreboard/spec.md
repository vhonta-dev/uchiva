# Spec Delta

## ADDED Requirements

### Requirement: Start a match against another competition opponent from the watch

When the signed-in wearer belongs to an open competition as a roster `player` or `operator` and has no blocking active game, Wear OS and Apple Watch SHALL let the wearer pick an eligible roster opponent, adjust point target (`11` or `21`) and eligible scoring mode (`single` or `two-watch`), and start the game through the paired phone, opening the saved 0–0 scoreboard on confirmation.

#### Scenario: Switch opponents right after finishing a game

- **WHEN** a game finishes in an open competition with three or more roster members and the wearer views the final-score face on Wear OS or Apple Watch
- **THEN** the watch offers **Next opponent** alongside any eligible **Rematch** action
- **AND** selecting **Next opponent** opens that competition's roster so the wearer can pick a different opponent and start a new 0–0 game without using the phone

#### Scenario: Start a new match from the idle watch home screen

- **WHEN** the wearer has no active game on Wear OS or Apple Watch and belongs to exactly one open competition
- **THEN** the watch offers a direct action to pick an opponent from that competition's roster instead of only directing the user to phone or web

#### Scenario: Choose among multiple open competitions

- **WHEN** the wearer has no active game and belongs to multiple open competitions
- **THEN** the watch lets the wearer select an open competition (ordered by most recent activity) before picking an opponent from its roster

#### Scenario: Roster shows availability, guests, and smart scoring defaults

- **WHEN** the wearer views a competition roster on Wear OS or Apple Watch
- **THEN** each eligible opponent displays their name, competition win count, a `Guest` badge when applicable, and a `Playing` state when currently in another live game
- **AND** selecting a registered opponent with `twoWatchEligible: true` preselects two-watch scoring while selecting a guest or unready opponent defaults to one-scorer mode, with one-tap toggles for `11` / `21` and eligible scoring mode

#### Scenario: Lost watch reply during match creation

- **WHEN** the paired phone disconnects before the watch receives confirmation of a watch-initiated game creation
- **THEN** the watch shows that game creation is unconfirmed and retries the exact same `actionId` on reconnect without creating duplicate games

#### Scenario: Chosen opponent starts another game simultaneously

- **WHEN** another player starts a game with the chosen opponent before the watch request commits
- **THEN** the backend rejects the request with a busy-player error, no duplicate game is created, and the watch refreshes roster availability and explains why the match could not start
