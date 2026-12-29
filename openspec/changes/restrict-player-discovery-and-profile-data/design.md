# Design

## Context

`PlayersController` pipes `GET /api/players` through a mapper that includes versioned avatar URLs. `AvatarsService.readAvatar` verifies that the caller is registered and that the version is current. The controller responds with a year-long private immutable cache directive. The same mapper adds avatar URLs to competition roster and organizer data, and the self-profile mapper adds email to session, registration, and profile payloads. Account-deletion options return both the sign-in and linked profile email. Web, Android, and iPhone currently join friendship IDs to the global list and use it to populate roster choices.

## Goals / Non-Goals

Keep discovery scoped to a deliberate name search and keep known players accessible through the viewer's relationships and actual play history. Enforce data minimization at the server boundary. Use the existing competition visibility rules for game data and retain owner moderation.

## Decisions

### Bounded name discovery

Use `POST /api/players/search` with `{ query }` and a successful response of `{ players: [{ id, displayName }] }`. A body keeps name queries out of normal URL access logs. Use the verified player principal and the session guard's same-origin checks for browser requests. Use private, non-storable responses. Keep search terms out of application logs and telemetry.

Validate a single nonblank query up to 160 characters after trimming, and reject control characters. Use a Kysely DAO query against `active_players` with explicit `approval_status = 'approved'` and caller exclusion. Compare NFC-normalized, case-insensitive strings using a deterministic Unicode collation regardless of database default. Match a literal substring for longer queries and require exact equality for a one-character query. Keep diacritics significant to preserve distinct Czech and Ukrainian spellings. Sort exact matches first, then prefixes, then other matches, with normalized name and ID for tie-breaking. Bind the input as a value and use literal substring matching. Apply the cap of 20 in SQL and omit pagination and counts. Use a query timeout and check the execution plan on representative data. [PostgreSQL string functions](https://www.postgresql.org/docs/17/functions-string.html)

Start with 30 searches per approved player per minute across sessions and replicas, with `429` and `Retry-After` on overflow. Use an atomic PostgreSQL upsert on a per-player counter with a time window. Store only player ID, window, and count. Cascade deletion with the player and prune expired counters with the existing housekeeping job. Read and write through the runtime role and apply the table and grants as a versioned migration under the migration role before exposing search. Treat quota storage failure as temporarily unavailable. These limits reduce bulk discovery while allowing normal name lookup. [OWASP API security risks](https://api-security.owasp.org/editions/2023/en/0x11-t10/)

### Relationships and roster choices

Add `displayName` alongside `playerId` and `status` in the viewer's existing `GET /api/me/friendships` response. Join only the caller's relationships to their currently approved, active counterparties. Recheck target eligibility when creating or accepting a request. Keep saved friendship rows when a counterparty is suspended, so they can be shown again if access is restored. Refresh the viewer's relationships after a mutation.

Expose `GET /api/competitions/roster-suggestions` before the existing `:id` route. Return `{ players: [{ id, displayName }] }` for at most three eligible registered opponents. Reuse the participant-side logic from the stats DAO's opponents query, which reads both sides of `available_competition_games`. Use both sides without deduplicating before aggregation, count only the caller's finished games, and join to currently approved, active players. Exclude guest IDs, which have no player row. Sort by game count, then by the newest game creation timestamp among those completed games, then by opponent ID. Scope the endpoint to the verified caller and avoid entitlement-gated stats responses or an API field for the game counts.

Web, Android, and iPhone share these contracts. The player screen shows named relationships and starts with an empty search. The roster picker keeps accepted-friend suggestions and offers frequent opponents with controlled selection. Deduplicate rows by player ID across suggestions and search, preserve explicit role and deselection changes, and keep the chosen roster independent of the latest query. Debounce input, cancel or ignore late responses, and key data by viewer and query. Show empty, retry, and throttled states. Independent suggestion failures leave search and guest entry available. Existing watches stay on competition-scoped choices from their paired phones.

### Response projections and removal of photo delivery

Use explicit allowlists for player identity views and workflow-specific responses. Cover session bootstrap and registration, renewal, `/api/me`, profile updates, account-deletion options, friendship mutations and list, competition and scoreboard reads and writes, stats, invitations, watch setup and bridge messages. The restriction applies to account identity emails and photo fields, including storage keys and image URLs. User-entered display names remain user data. Keep verified emails internal to Firebase identity, account linking, ownership verification, and admin moderation. When confirming deletion, show the matched display name and keep the existing fresh-authentication and player-ID confirmation checks. Registration views use flow status and grant or session lifecycle rather than email as a view key.

Retire `GET /api/players`, `GET /api/players/:id/avatar/:version`, and `POST /api/me/avatar` with non-storable gone responses during cutover. Remove image delivery and cache lookups from the public route, including the conditional branch. Keep `POST /api/me/avatar/remove` as an idempotent self-service request with a sanitized response. Reuse its player-storage lock and private GCS retirement queue. Existing stored objects remain private until removed through self-service or account deletion. The admin API keeps verified emails for moderation. It has no new photo route.

Remove obsolete identity fields from client models and photo UI. Use initials or a default symbol everywhere that used a player photo. Remove native photo loading and evict old avatar entries from the app's HTTP and in-memory caches during upgrade. Updated web pages ignore past avatar paths and clear app-managed avatar caches if present. A newly retired server route cannot erase images already stored on an unmanaged browser or old install, so updated clients must stop referencing those URLs. [MDN Cache-Control](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control)

## Risks / Trade-offs

- Name matching still reveals matching names to approved searchers. Literal matching, caps, quotas, and scoped alternative lists limit bulk collection. Same-name results can be selected independently by ID with no private contact field to disambiguate them.
- Older native clients require email in some decoding paths and use the global list to build rosters. Release prepared clients around the cutover and verify the actual old-client failure modes before promoting the backend.
- A backend rollback to the old API would restore the exposure. Plan operational rollback with the sensitive routes fenced and use a forward fix for core flow regressions.

## Migration Plan

Archive or sync `auto-approve-new-players` before applying this change's player-registration deltas. They build on the approval behavior already deployed in code. Keep the separate game-visibility change's rules for participants, spectators, and organizers.

Apply the quota migration before the new API reaches production. Add the search, roster suggestions, and self-contained friendship routes or fields ahead of the cutover so web and native builds can be exercised on a trusted staging origin. Prepare updated phone clients to read the new projections and discard old avatar data. Remove sensitive response fields and retire the former directory and photo routes as the privacy cutover, with the updated web build and available native releases. Verify that old URLs and conditional requests serve no data after routing changes. Preserve game, identity, and relationship records throughout.
