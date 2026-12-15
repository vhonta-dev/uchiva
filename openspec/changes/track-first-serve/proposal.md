# Proposal

## Why

The app already knows when service switches, but it does not know which player serves next. A saved first server lets both players see a consistent serve indicator as they score, correct points, and start rematches.

## What Changes

- Add a competition-wide **First serve** setting for free-form competitions. Offer **Alternate** by default, **Previous winner**, and **Random each game**.
- Choose and save a first server for every new game and rematch. **Alternate** and **Previous winner** use the history of the same pair within the competition.
- Mark the next server visually on live Wear OS, phone, and web scoreboards. Use a rose marker with a subtle local glow on the watch, with an accessible indication on every surface.

## Capabilities

### New Capabilities

- `serve-tracking` owns first-serve strategies, saved service assignment, and the next-server indication.

### Modified Capabilities

## Impact

Web and Android phone competition creation and live scoreboards gain serve UI. Wear receives first-server data from its paired phone and updates its live indicator with queued points. NestJS owns service assignment and persists it in D1 through an additive migration. The public showcase needs refreshed screenshots of the affected scoreboards.
