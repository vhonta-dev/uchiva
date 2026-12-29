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

Scope `GET /api/players` to the caller, followed by their active, approved accepted friends. Keep the existing `{ players: [{ id, displayName }] }` response shape. Roster forms that use this route include the caller as the organizer. Apply the same authenticated, private, non-storable response policy as the current relationship route.

Expose `GET /api/competitions/roster-suggestions` before the existing `:id` route. Return `{ players: [{ id, displayName }] }` for at most three eligible registered opponents. Reuse the participant-side logic from the stats DAO's opponents query, which reads both sides of `available_competition_games`. Use both sides without deduplicating before aggregation, count only the caller's finished games, and join to currently approved, active players. Exclude guest IDs, which have no player row. Sort by game count, then by the newest game creation timestamp among those completed games, then by opponent ID. Scope the endpoint to the verified caller and avoid entitlement-gated stats responses or an API field for the game counts.

Web, Android, and iPhone share these contracts. The player screen shows named relationships and starts with an empty search. The roster picker keeps accepted-friend suggestions and offers frequent opponents with controlled selection. Deduplicate rows by player ID across suggestions and search, preserve explicit role and deselection changes, and keep the chosen roster independent of the latest query. Debounce input, cancel or ignore late responses, and key data by viewer and query. Show empty, retry, and throttled states. Independent suggestion failures leave search and guest entry available. Existing watches stay on competition-scoped choices from their paired phones.

### Response projections

Use explicit allowlists for player identity views and workflow-specific responses, including session, registration, profile, deletion, friendship, competition, scoreboard, statistics, invitation, and watch data. Keep photo bytes, image URLs, versions, and storage keys out of all player records. Omit email addresses from all other-player records (`GET /api/players`, `POST /api/players/search`, friendships, competitions, scoreboards, statistics, invitations, and watch data). Retain the caller's own verified email in verified self-account responses (`GET /api/me`, `POST /api/me/profile`, `POST /api/me/avatar`, `POST /api/me/avatar/remove`, session bootstrap and registration/approval status, and verified account-deletion options) so users can confirm their signed-in identity and existing Android and iPhone clients keep payload compatibility. User-entered display names remain user data. Keep verified emails available to Firebase identity, account linking, ownership verification, and admin moderation. When confirming deletion, show the matched display name and verified email alongside the existing fresh-authentication and player-ID confirmation checks.

### Authorized profile photo delivery

Use an authenticated `GET /api/players/:id/avatar` to stream the current image from private storage. A Kysely query obtains the avatar key only for an active, approved target when the verified active, approved caller is the target or their canonical pair in `player_friendships` has an `accepted_at` value. Photo authorization applies independently of competition access and moderation privileges. Check it before looking up image bytes in the server cache or storage. For an otherwise signed-in caller, use the same `404` for an unavailable image, ineligible target, or missing accepted friendship.

Use `Cache-Control: private, no-store` on image responses and errors, and omit conditional validation for the new route. The existing server byte cache can remain keyed by private object version behind the authorization check. Keep `POST /api/me/avatar` and `POST /api/me/avatar/remove` with sanitized responses and the existing owner checks, crop workflow, player-storage lock, and GCS cleanup. The avatar read contract requires no photo schema migration or change to stored images. [MDN Cache-Control](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control)

Web and native phones construct image requests from player IDs for their own profile and already known accepted friends, using session credentials and bypassing persistent avatar caches. Use the existing centered crop. Refresh visible avatars on relevant profile or friendship changes and on view or app re-entry. Keep loaded images only in the active viewer's presentation state. Discard them on sign-out, account switch, or failed reauthorization and render initials when the image is unavailable. Evict old app-managed avatar caches at upgrade. Paired watches continue to use names and scoped game data.

## Risks / Trade-offs

- Name matching still reveals matching names to approved searchers. Literal matching, caps, quotas, and scoped alternative lists limit bulk collection. Same-name results can be selected independently by ID with no private contact field to disambiguate them.
- Previous releases may have stored avatar responses locally for up to a year. Enforce the new policy on every server route at cutover and stop updated clients from reusing those responses. Previously downloaded copies outside the app's control may persist.
- A backend rollback to the old API would restore the exposure. Plan operational rollback with the sensitive routes fenced and use a forward fix for core flow regressions.

## Migration Plan

The player-registration deltas build on the current automatic-approval contract. Apply the existing competition visibility rules for participants, spectators, and organizers independently of player photo authorization.

Apply the quota migration before the new API reaches production. Add search, roster suggestions, self-contained friendship data, and the authorized image route so updated web and native builds can be exercised on a trusted staging origin. Apply the same photo authorization to the previous versioned image route for any overlap, with non-storable responses and no conditional validation. When the updated web build and native releases are ready, remove photo fields from player projections while keeping verified self-email on self-account and registration responses, narrow the old directory route to the caller and accepted friends, and retire the legacy versioned image route. Verify that denied reads and retired routes never serve image data, including on conditional requests. Preserve existing photos and game, identity, and relationship records throughout.
