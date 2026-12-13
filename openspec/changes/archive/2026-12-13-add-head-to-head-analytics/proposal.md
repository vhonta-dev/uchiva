# Proposal

## Why

Players can review individual games today. A head-to-head view lets them see how their results, scores, and rally timing evolve across games with the same opponent.

## What Changes

- Add a private, responsive Stats page with an opponent picker, results and trends, decisive moments, runs and comebacks, tempo and session statistics, local calendar patterns, and a paginated game list with score progression.
- Show score progression beside the rally list on the finished web scoreboard.
- Compute analytics from existing finished games and effective rally history. Keep scoring and persistence inputs as they are.

## Capabilities

### New Capabilities

- `game-analytics` covers the private pair view, its metrics and sample thresholds, and finished-game progression on the web.

### Modified Capabilities

None.

## Impact

NestJS and the responsive web app gain read-only routes. The existing private D1 connection supplies the analytics data. iPhone users access Stats through the web app. Android phone, Wear OS and the paired-device protocol require no changes. A native phone version is a follow-up.
