# Proposal

## Why

An approved Uchiva account can currently browse games between unrelated players. Players should be able to play and review their own games while sharing them with accepted friends. The Uchiva owner needs a complete view for administration.

## What Changes

- **BREAKING** An approved spectator can view a game only when it has a registered competitor and they are an accepted friend of every registered competitor. A pending request does not grant access. Players retain access to their own games, and the current game organizer can see the game they operate.
- Give the existing approved Uchiva owner account read access to every live and saved game through ordinary competition browsing. Playing, scoring, and competition actions continue to require their existing permissions.
- Apply the game visibility rule to competition browsing and win totals, scoreboards, rally history, game links, and live updates. Keep competitions discoverable to their organizers, roster members, and viewers with at least one visible game.
- Gate joining a competition as an operator on existing competition access. Operator status alone does not grant access to existing games or scores between other players.

## Capabilities

### New Capabilities

### Modified Capabilities

- `competitions` — Scope discovery, game reads, roster wins, and live updates to the viewer. Add the owner exception and prevent operator self-join from bypassing visibility.
- `game-history` — Authorize direct rally history reads using the same game visibility rule.
- `watch-game-scoreboard` — Apply game visibility when paired devices resolve and refresh scoreboards, and clear a scoreboard when the phone confirms access has ended.

## Impact

- NestJS and PostgreSQL enforce visibility from verified sessions, existing competition and game roles, and accepted friendship records. The existing owner identity supplies the admin exception. The proposal requires no new database schema or infrastructure.
- Web, Android phone, and iPhone/iPad receive filtered lists, scores, and wins, and show a generic unavailable state for inaccessible links. Stats still compares the signed-in player with their own opponents.
- Wear OS and Apple Watch continue to request eligible games through their paired phones. The bridges relay the authorized state or an unavailable response, using the existing pairing transports.
