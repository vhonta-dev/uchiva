# Proposal

## Why

Remembered game references and accumulated invitations can strand paired watches on old games. Multiple simultaneous games for one player make it harder to discover the game in progress.

## What Changes

- Enforce one in-progress game per player across competitions, including creation, rematch and correction that reopens a game.
- Allow either participant or the competition organizer to abandon a live game with confirmation.
- Discover active games for the signed-in player from the server on both paired watch platforms and prioritize resuming them.
- Keep only the newest invitation for each recipient, and stop showing invitations to terminal games.
- Let players resolve existing overlapping games by opening and abandoning them individually.

## Capabilities

### New Capabilities

### Modified Capabilities

- `competitions` defines global participation, reopening eligibility, and abandonment.
- `game-invitations` defines the current invitation.
- `watch-game-scoreboard` defines server-backed game discovery and recovery.
- `serve-tracking` defines first-serve assignment when simultaneous game starts conflict.

## Impact

NestJS and D1 enforce participation eligibility atomically. Android and iPhone relay active games through existing watch connections. Web and both phones expose participant abandonment and clear conflicts. Wear OS and Apple Watch prioritize current games.
