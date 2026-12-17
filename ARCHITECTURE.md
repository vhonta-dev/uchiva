# Uchiva architecture

The responsive web, Android, and iPhone apps call one NestJS HTTP API. The public Cloudflare
Worker enforces Cloudflare Access and forwards the verified email to the
private NestJS container. NestJS owns player registration, game authorization,
and persistence.

## Decision: Execute NestJS queries through a private D1 binding

NestJS owns the database schema types and Kysely queries. It compiles
parameterized SQLite statements and sends them to
`POST http://ping-pong-db.internal/query`. The private HTTP transport is
implemented through a Cloudflare container outbound intercept. The named
Worker entrypoint prepares and binds the statement on `DB` and returns rows.
Wrangler uses that same binding as the target for migrations in
`deploy/migrations`.

Feature DAOs own application queries and ordered batches. The shared
[database provider](apps/backend/src/infrastructure/database/database.ts)
passes compiled statements to the
[D1 client](apps/backend/src/infrastructure/database/d1.client.ts).
The [backend development guide](apps/backend/AGENTS.md) traces scoring from
the route through the service and DAO.

The public Worker has no route to the query entrypoint. The container runs with
internet egress disabled. It has no database API token. NestJS is trusted
with SQL access to the bound database and constructs all SQL itself.
Client-supplied values go through parameter binding, and authorization stays
in NestJS. The gateway handles transport and exposes generic errors.

Direct D1 REST was considered. It would remove the private transport but
require internet egress and an account-scoped D1 credential in the container.
The binding limits the transport to the configured database and avoids
issuing or rotating that credential.

Validate each environment by applying the migrations and checking
`GET /api/db/health` through the signed-in application. Local integration tests
exercise backend-compiled statements against isolated D1, including concurrent
closure and rejected gateway requests.

## Live competition updates

Competition details include a D1 revision committed with the game change.
On a successful write, NestJS sends the committed competition ID and revision to
the Worker in private response headers. The Worker strips those headers and can
send a best-effort revision hint to a Durable Object for that competition.
The relay holds bounded, short-lived server-sent event connections and no game
data. Cloudflare Access and the existing registered-player check authorize each
subscription before it reaches the relay.

The web, Android phone, and iPhone clients treat events as requests to refresh the authenticated
competition detail. Only the saved snapshot advances the displayed revision.
Foreground polling also catches writes when a hint is lost or the stream is
unavailable. All game writes still go through the ordinary NestJS HTTP routes.

Apply the additive D1 migration before releasing code that reads the revision.

## Paired watch scoring

Wear OS relays through Android using the Wear OS Data Layer. Apple Watch relays
through iPhone using Watch Connectivity. The Apple pairing exchanges
[versioned messages](apps/apple/Sources/UchivaCore/WatchProtocol.swift) for game
offers, compact snapshots, scoring actions, and invitation handoff. The
[iPhone bridge](apps/apple/iPhone/Watch/PhoneWatchBridge.swift) confirms the
current player and sends the same authenticated game requests used by the phone UI.
Session credentials stay in the iPhone Keychain.

Apple Watch persists point intents before displaying them. It sends them in order
with stable action IDs and derives the displayed score from its latest authorized
snapshot and remaining local points. A lost reply triggers reconciliation with
the phone. A different signed-in scope clears previous game data and pending
actions. The Worker and NestJS remain authoritative for revisions, scoring access,
and results.
