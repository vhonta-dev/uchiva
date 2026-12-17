# Design

## Context

The existing rules know the service rotation boundary for 11- and 21-point games and at deuce. The backend stores free-form competitions and a saved score for each game, but neither a competition strategy nor a first server is currently recorded. The watch can display a score that includes queued points before the phone saves them.

## Goals / Non-Goals

**Goals**

- Make a first-serve decision once for each saved game and let all viewers derive the same next server from their displayed state.
- Let free-form competitions define their strategy choices and default in a way that can be extended when other competition types are added.

**Non-Goals**

- New competition types, manual service overrides, or service history backfills.

## Decisions

1. **Persist the strategy and first server.** Add a validated strategy with API values `alternate`, `previous-winner`, and `random-each-game`, defaulting to `alternate` for free-form competitions. Persist it on the competition. Add a nullable first-server player ID for games and include it in new game's creation history. Use the current type's supported options and default at creation without adding rules for future types. Old games retain an unknown first server. Include a stable assignment order, such as the competition revision allocated to each newly started game, so simultaneous creations can alternate reliably.
2. **Assign at the guarded insert.** The NestJS service creates an unbiased random candidate when needed. The DAO resolves any preceding game for the exact unordered pair in the same competition in the authorized D1 creation batch. Alternate uses the newest saved assignment, including games still active or later abandoned. Previous winner uses the latest saved winning result, ordered by finished time with a deterministic tie break. It can use legacy finished results with known winners. Any random fallback is saved with the game. Rematches reuse the same creation path and policy. A reused rematch response returns the existing assignment and emits no new assignment or event.
3. **Make the assignment available on both reads.** Include `firstServeStrategy` on competition creation and reads. Return optional `firstServerId` in normal game responses and the authorized compact watch scoreboard. The phone retains it through shared protocol parsing and reserialization and forwards it in the fallback competition read when available. Derive the marker by player ID. Web and phone use saved scores. The watch recomputes from its confirmed snapshot plus queued points, and hides the marker once its displayed result is terminal. Missing first-server data from an older app or game results in an unmarked scoreboard.
4. **Use the app's rotation rules.** The first server stays through the first rotation interval. Before deuce, switch after each complete interval of combined points. At deuce, preserve the current phase and alternate after each subsequent point. Extend the shared test fixtures across TypeScript and Kotlin so board indicators agree with service boundaries. Keep the server marker visually separate from the existing pulsing switch-hands cue. Use an accessible name or state description beside a visually distinct marker. On Wear, align the rose marker and restrained glow to the serving player's row in the approved stacked layout.

## Risks / Trade-offs

- Looking up pair history before the write can let concurrent requests choose the same predecessor. Select the predecessor inside the atomic creation batch and test concurrent starts with reversed player order.
- A watch can be updated ahead of its phone. Treat the new snapshot field as optional and derive service only when the game, target and first-server data are available.

## Migration Plan

Apply an additive migration to D1 before rolling out the backend. Keep old competitions usable with the default strategy and retain all history. NestJS uses the existing private Worker D1 binding and remains the authorization boundary. Release backend and web, then the Android phone bridge and Wear app. Roll back application bundles independently while leaving the additive columns and saved assignments in place.
