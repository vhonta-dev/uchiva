# Backend development

Start with the relevant capability in [OpenSpec](../../openspec/specs) and check for an active change. Find the owning NestJS module under `src/`.

- Put route declarations, request DTOs, verified identity extraction, and response mapping in the feature's `http/` directory. Keep each controller in its own file. Import decorated DTO classes as runtime values so Nest can validate incoming bodies.
- Put workflows and authorization in a feature service. Inject the feature DAO for PostgreSQL reads and writes. Keep SQL, row types, and transactional batches inside `persistence/`. Expose operations named for what they do, such as recording a point or closing a competition.
- Keep each infrastructure client (PostgreSQL, GCS avatar storage, Firebase identity, Web Push, workload auth) in its own file under `src/infrastructure/`. Inject the shared [`Database`](src/infrastructure/database/database.ts) provider into DAOs and export only the feature providers other modules use. Read [ARCHITECTURE.md](../../ARCHITECTURE.md) before changing persistence, locking, or live revision notifications.

For scoring, follow the [point route](src/competitions/http/competitions.controller.ts) through the [competition service](src/competitions/competitions.service.ts) to the [competition DAO](src/competitions/persistence/competitions.dao.ts). Use `Database.write` for short invariant-sensitive write transactions and explicit affected-row or `RETURNING` checks inside the transaction. Add schema changes as versioned migrations in `src/infrastructure/database/migrations/`. Verify authorization, retries, and concurrent closure in the [PostgreSQL integration suite](../../deploy/database.test.js).

Run `npm test` from the repository root (with Docker and OpenSSL available) for NestJS, PostgreSQL, Firebase, GCS, SSE, and Web Push integration tests. Run `npm run check` for the full repository checks.
