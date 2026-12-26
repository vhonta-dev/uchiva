# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Users

1. The player recording the score comes first. Between rallies, they need to award the point to the right player, confirm the score and next server, and recover quickly from an input mistake.
2. The opponent comes second. They need a clear view of the same score, who serves next, and when to switch hands.
3. Everyone else follows, including other competition members following live play and organizers managing rosters, games, and results. An organizer who is recording the score has the scorer's needs in that moment.

## Product Purpose

Uchiva is an open-source platform for sports scoring, match tracking, and competition management. Table tennis is the first supported sport. A player can keep score at the table, both players can follow the same game, and the group can revisit the result and how the rallies unfolded.

The [product roadmap](docs/roadmap.md) tracks community development, additional sports, and future paid features.

## Operating Context

- Uchiva spans the responsive web dashboard, native Android and iPhone apps, and paired Wear OS and Apple Watch apps.
- Before play, registered players organize a competition and add players to its roster. Games draw their players from that roster and can be played to 11 or 21.
- During play, players can use touch on Wear OS or Apple Watch through their paired phones. The phone and web scoreboards support live scoring and display the next server, score, and rally history for the selected game.
- After play, players can review the result, start a rematch, and compare head-to-head results on the web or either phone platform.

## Capabilities and Constraints

- Authorized viewers follow the same saved game across devices. The live score, next server, and rally history must agree with the selected game's saved state. [Architecture](ARCHITECTURE.md) · [Competition requirements](openspec/specs/competitions/spec.md)
- Eligible corrections update the recorded result and rally sequence. Saved rematches and closed competitions constrain which corrections are available. [Game history requirements](openspec/specs/game-history/spec.md)
- The hosted instance requires an invitation to play. The public showcase describes the app and uses fictional players in its screenshots. [Project README](README.md) · [Showcase](apps/web/about.html)

## Product Principles

- Keep the time and attention needed to record a rally low so play can resume quickly.
- Make the effect of a scoring action clear to the scorer and keep the result legible to their opponent.
- Make mistakes recoverable and ground live views and historical results in the same recorded game.
- Give competition management and analysis the detail they need while keeping live play focused on the people at the table.

## Accessibility & Inclusion

At the table, players may have a hand occupied and only a moment to glance at a screen. Both watch platforms support touch scoring, haptic point confirmation, and switch-hands cues. Web workflows support desktop and phone browsers. [Watch scoreboard requirements](openspec/specs/watch-game-scoreboard/spec.md) · [Game analytics requirements](openspec/specs/game-analytics/spec.md)
