# Design

## Context

Competition list, detail, rally history, and SSE routes currently require an approved account. The list has no viewer filter. The detail projection supplies the competition's full game list and roster win totals. SSE distributes the competition revision to every subscriber. Paired scoreboards already have a separate eligibility check for the signed-in phone's player. Head-to-head Stats already queries exact pairs that include the viewer.

## Goals

- Use one server-side game visibility rule wherever saved game data leaves the backend.
- Preserve existing authorized scoring and retries, result review, and participant rematch navigation across clients.
- Apply the rule to existing data immediately at deployment using the current API routes, PostgreSQL records, and pairing transports.

## Decisions

### Use the verified viewer and the saved game roles

Pass the verified viewer's player ID and owner status from the Uchiva application session into the competition service. Reuse the comparison with `UCHIVA_OWNER_FIREBASE_UID` from the existing owner authorization helper. Keep that identity check inside NestJS. The rule uses registered competitor IDs from `competition_roster`, the current game organizer stored in `creator_id`, and accepted rows in `player_friendships`. Scorer takeover changes `creator_id`, so future reads use the new organizer. Use the existing `available_competition_games` fence for account deletion.

Put the reusable visibility predicate in competition persistence and compose it with set-based Kysely queries. Use the predicate on competition list and detail, scoreboard, rally history, rematch links, and game-specific mutation access. A role-dependent write such as operator self-join or takeover must check visibility in the same transaction as the write, using the existing competition lock where the operation already requires it. Evaluate takeover against the game before assigning the new scorer and apply the existing action checks independently. When a permitted operation returns competition detail, project it as the acting viewer.

### Compute game-derived values from the same authorized rows

Authorize competition discovery from the owner, competition organizer, registered roster membership, or the existence of a visible game. Build list and detail roster wins from visible finished games inside the same read snapshot as related rows. A roster role can open its competition and support valid setup even when no existing games are visible. A visible source or successor exposes a link only when the linked game also passes the predicate. Keep generic unavailable responses for hidden IDs, including on game mutations, and use the existing generic busy response when a scheduled pair conflicts with an in-progress game. Keep player discovery and Stats tied to their current directory and exact-pair contracts.

### Scope live delivery to what changed for the subscriber

Keep the PostgreSQL `LISTEN` connection and the existing revision hint format. Authorize the initial `ready` event against the subscriber's competition access. On an internal `NOTIFY`, coalesce updates by competition and recheck each viewer's access against current data. Compare a lightweight fingerprint of visible game IDs and their saved versions, authorized links, and roster or competition changes with the previous visible projection. Exclude the raw revision from this comparison. Send a `changed` hint only when the visible projection changes. Existing clients use the revision as a comparison token and fetch saved detail after a hint. If eligibility has ended, close the stream without game data and have clients revalidate on reconnect or foreground refresh. Keep periodic saved reads so acceptance of a friendship can take effect even if no game is changing. Reconcile changed visibility even when the underlying competition revision is equal to the last saved revision.

### Reconcile client and paired device state on a definitive denial

In `apps/web`, use the viewer-scoped competition query and route coordinator to evict the denied selection and its history, refresh the list, and show a generic unavailable state. Apply the same behavior in the `apps/android/mobile` competition state and `apps/apple/iPhone` competition store. Preserve the last confirmed state while reconnecting and clear it on confirmed denial or account switch. Discard delayed results whose viewer or game selection no longer matches. On iPhone, reconcile associated Live Activity content when the selected game becomes unavailable.

The Android and iPhone watch bridges remain the boundary for authenticated requests. When a previously offered or selected scoreboard is denied, send an unavailable result through the existing Data Layer or Watch Connectivity response and clear references for that account and game. `apps/android/wear` and `apps/apple/Watch` should drop that game's snapshot and queued actions after a definitive denial. Temporary transport failures still use the existing offline scoring and retry paths. Keep watch discovery scoped to eligible personal, operated, or invited games. The owner's full game list is available through web and phone competition browsing.

## Risks and Trade-offs

- Hidden games can leak through derived values even when the list is filtered. Exercise direct reads, game mutations, roster wins, rematch references, readiness checks, and push or stream delivery with mixed-visibility fixtures. A previous scorer who has lost access can receive a generic handoff notification without the game link, scorer name, or score. Game invitations use the recipient's playing membership.
- SSE fan-out adds visibility reads to the live path. Coalesce burst notifications, share work for connections with the same viewer and competition, and verify query plans against mixed rosters and accepted friendship pairs. Keep the existing connection and lease bounds.
- The active `add-roster-roles` change broadens competition and operator flows. Apply this visibility predicate to those paths as well, including roster updates while a game is open and operator takeover. Interpret roster role as an action permission within the viewer's visible game set.

## Migration Plan

NestJS uses its existing verified-TLS Cloud SQL PostgreSQL connection and existing friendship, roster, session, and game records. Deploy the backend and web build together, then roll out the native client reconciliation changes. Exercise older native clients against the new filtered reads and missing-resource responses before rollout. The server-side checks apply to every supported client at deployment.
