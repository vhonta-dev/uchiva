# Proposal

## Why

The Apple Watch gesture picker clips its selection on a physical watch. The small serve marker is hard to see between rallies, and inconsistent row order and feedback make scoring harder.

## What Changes

- Use two fully selectable gesture rows with a clear selected checkmark and keep deliberate selection safe from automatic navigation.
- Highlight the entire serving player's row using Uchiva colors and a visible serve label.
- Keep the wearer first and score positions stable across scoring modes, corrections and serve changes.
- Clarify read-only scoring and prioritize pending saves, rejected points and switch-hands feedback.

## Capabilities

### New Capabilities

### Modified Capabilities

- `watch-game-scoreboard` defines watch selection, consistent score layout, and status feedback.
- `serve-tracking` defines a legible serving-row treatment on both watches.

## Impact

Compose and SwiftUI watch views and their state holders change together. Shared generated theme tokens support the serving row where needed. Review the public showcase and update affected fictional-player screenshots.
