# Backend development

Start with the relevant capability in [OpenSpec](../../openspec/specs) and check for an active change. Find the owning NestJS module under `src/`.

- Put route declarations, request DTOs, verified player extraction (`@VerifiedPlayer()`), and response mapping in the feature's `http/` directory. Keep each controller in its own file. Import decorated DTO classes as runtime values so Nest can validate incoming bodies.
- Put workflows and authorization in a feature service. Inject the feature DAO for PostgreSQL reads and writes. Keep SQL, row types, and transactional batches inside `persistence/`. Expose operations named for what they do, such as recording a point or closing a competition.
- Keep each infrastructure client (PostgreSQL, GCS avatar storage, Firebase identity, Web Push, workload auth) in its own file under `src/infrastructure/`. Inject the shared [`Database`](src/infrastructure/database/database.ts) provider into DAOs and export only the feature providers other modules use. Read [ARCHITECTURE.md](../../ARCHITECTURE.md) before changing persistence, locking, or live revision notifications.

For scoring, follow the [point route](src/competitions/http/competitions.controller.ts) through the [competition service](src/competitions/competitions.service.ts) to the [competition DAO](src/competitions/persistence/competitions.dao.ts). Choose the narrowest lock helper on [`Database`](src/infrastructure/database/database.ts):
- `Database.mutate` / `Database.transaction` / `Database.transactionBatch` for lock-free independent row/table writes.
- `Database.writeCompetition(competitionId, ...)` for competition-local writes (`81724003`).
- `Database.writeCompetitionWithPlayers(competitionId, playerIds, ...)` for cross-competition active-game transitions (sorted `81724004` before `81724003`).
- `Database.playerStorage(playerId, ...)` for short DB-only avatar/deletion transitions (`81724002`); never perform GCS or Firebase HTTP calls inside an open DB transaction.
- `Database.write` (`81724001`) only for rare cross-entity identity or deletion acceptance writes.

Background cleanup (due account deletions, expired tombstones, expired/revoked auth & `watch_readiness` rows, and eligible `avatar_cleanup` GCS objects) runs in the standalone daily CLI worker [`run-housekeeping.ts`](src/account-deletion/run-housekeeping.ts) (`PGPOOL_MAX=1`), not in-process timers.

Add schema changes as versioned migrations in `src/infrastructure/database/migrations/`. Verify authorization, retries, scoped locks, `game_metrics`, avatar caching, and housekeeping in the [PostgreSQL integration suite](../../deploy/database.test.js).

Run `npm test` from the repository root (with Docker and OpenSSL available) for NestJS, PostgreSQL, Firebase, GCS, SSE, and Web Push integration tests. Run `npm run check` for the full repository checks.
