# Proposal

## Why

A watch scorer who has just finished a game must switch devices to start the next game against the same opponent. The saved result is the natural place to offer a rematch while keeping the existing dismissal flow accessible.

## What Changes

- Show **Rematch** beneath the confirmed final score for the eligible organizer.
- Keep the vertical swipe to the second page and its **Finish** action available.
- Open the exact saved rematch on the initiating watch, and let participants following the source game follow the saved successor.
- **BREAKING** An eligible finished game can have one direct rematch. Further games can be started by rematching that successor. Requests for the same source resolve to its existing rematch when authorized.

## Capabilities

### New Capabilities

### Modified Capabilities

- `competitions` extends rematch eligibility, creation, and retry behavior across clients.
- `wear-game-scoreboard` adds Rematch to the final-score face and follows the saved successor.

## Impact

The Wear target, shared protocol, Android phone bridge, NestJS competition module, and web and phone rematch controls need coordinated changes. The Worker continues relaying committed revisions. The public showcase gains the watch rematch flow.
