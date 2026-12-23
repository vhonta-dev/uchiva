# Proposal

## Why

With Uchiva now running continuously on Google Cloud K3s and Cloud SQL PostgreSQL (a tight single-node + small connection-pool footprint), several Cloudflare-era workarounds and client-side polling/networking bugs dominate real-world latency, watch battery drain, and unnecessary database traffic:

- **Apple Watch scoring takes 3–5 sequential HTTPS calls + 2–3 Bluetooth RPCs per point tap:** `WatchStore.sync()` polls `.snapshot` every 2s and `.offers` every 5s (even mid-game), blocks queued point delivery behind `.offers` and `.snapshot` reads, writes `WatchStorage` synchronously on `@MainActor` 3× per point, and `PhoneWatchBridge.submit()` throws away the `POST /points` response to make a second `GET /scoreboard` call.
- **Wear OS + Android phone bridge wastes battery and fires Cloudflare relics:** `WatchScoreboardBridge` still runs a 60s `warmUp()` (`GET /api/health` for sleeping Cloudflare containers), kills the watch's SSE subscription every 20s, accidentally forwards `CompetitionEvent.Ready` as `changed` (causing a Bluetooth + HTTP storm every 20s), polls `/snapshot` every 4s (plus `/offers` every 4s on finished games), performs 2 HTTP calls per point with a brittle 850ms secondary timeout, and executes blocking `SharedPreferences.commit()` on the main thread 3× per point.
- **iPhone opens duplicate SSE streams & polls aggressively:** Pushing `GameScoreboard` onto `NavigationStack` keeps `CompetitionDetailView`'s `.task` active — creating 2–3 concurrent SSE connections + 2×5s unconditional polling loops, unconditional 60s `POST /api/competitions/watch-readiness` requests, zero HTTP/avatar disk caching (`URLSessionConfiguration.ephemeral`, `urlCache = nil`), and `@MainActor` SSE parsing.
- **Android networking & startup overhead:** `HttpTransport` opens raw `HttpURLConnection` sockets with `disconnect()` (no HTTP/2 pooling, no disk cache, no coroutine cancellation), runs a 4-step sequential startup waterfall, uploads avatars as lossless PNG, and ships release APKs with R8 disabled (`isMinifyEnabled = false`).
- **Triple-fetch on open & double-fetch on every point across all clients:** Opening a competition fetches `GET /api/competitions/:id` 3× (initial load, watcher start, SSE `ready`), and scoring a point returns a `CompetitionGame` without `revision` or a compact watch scoreboard, forcing an immediate `GET /api/competitions/:id` plus a matching SSE refetch.

## What Changes

- **Backwards-compatible Backend Contract Additions (`apps/backend`):**
  - Include competition `revision` on `CompetitionGame` write responses (`awardPoint`, `correctGame`, `takeOverScoring`, `updateScoringMode`, `abandonGame`, `dismissGame`, `createGame`, `rematch`) so clients advance `competition.revision` in place without post-write refetches.
  - Support an optional `?view=scoreboard` query parameter on watch-callable game mutation routes (`POST /points`, `undo`, `redo`, `scorer`, `scoring-mode`, `abandon`, `dismiss`) that returns the compact `WatchSnapshot` directly in **1 HTTP round trip instead of 2**.
  - Emit `{ "revision": <number> }` in the SSE `ready` event (`event: ready`) so reconnecting clients skip full snapshot refetches when their saved revision already matches.
- **Apple Watch & iPhone Optimizations (`apps/apple`):**
  - **Apple Watch:** Separate outbox command delivery from periodic reads so `point()` dispatches `.command` immediately; stop fetching `.offers` while playing a selected game; raise live-game fallback poll from `2s` to `20s` when iPhone `WatchHint` pushes are active; move `WatchStorage.save()` off `@MainActor`; add a bounded timeout on `WCSession.sendMessageData`.
  - **iPhone:** Deduplicate `CompetitionStore.watch(_:)` per competition ID (ref-counted active watcher); stop 5s polling while SSE is healthy (falling back to 30–60s polling only on stream failure with exponential backoff); apply returned game + `revision` in place and skip `ready` refetches when revision matches; POST `watch-readiness` only on state change or long TTL expiry; switch `APIClient` from `.ephemeral` (`urlCache = nil`) to `.default` with bounded `URLCache` (keeping `httpShouldSetCookies = false` + `NoRedirect`), add `NSCache` + in-flight avatar dedup, and parse SSE off `@MainActor`; parallelize `Directory.load()` and `PhoneWatchBridge.receive(.offers)` with `async let`; use `?view=scoreboard` in `PhoneWatchBridge.submit()` and `forcingRefresh: false` on fresh sign-in.
- **Wear OS & Android Optimizations (`apps/android`):**
  - **Wear OS & Bridge:** Remove Cloudflare `warmUp()` and `STARTUP_GRACE_MILLIS = 30_000L`; fix `WatchScoreboardBridge.subscribe` so `CompetitionEvent.Ready` does not push `changed`; replace the 20s hard SSE kill with a keepalive-managed stream; use `?view=scoreboard` for 1-RTT watch mutations (removing the secondary `GET /scoreboard` and 850ms timeout); raise Wear fallback poll from `4s` to `20s` and stop polling `/offers` on finished games; move `PendingWatchCommandStore` `.commit()` onto `Dispatchers.IO`.
  - **Android Phone:** Migrate `HttpTransport` and `CompetitionEventStream` to a shared `OkHttpClient` (HTTP/2 pooling, gzip, coroutine `Call.cancel()`, bounded disk `Cache` for immutable avatars); deduplicate in-flight avatar loads and compress uploads as `WEBP_LOSSY`/`JPEG`; eliminate triple-fetch on open and post-write refetches using returned `revision` and `ready` revision; stop 30s polling on closed competitions; parallelize startup/directory requests; switch fresh sign-in to `getIdToken(false)`; enable R8 (`isMinifyEnabled = true`) in release builds.
- **Web Compatibility (`apps/web`):**
  - Consume `revision` from mutation responses and SSE `ready` events in `entities/competition` so web also eliminates triple-fetch on open and post-write double-fetching.

### Out of Scope

- Native push notifications via Firebase Cloud Messaging (FCM) for game invitations (separate future change once core scoring/polling optimizations are verified).
- Web bundle splitting / lazy Firebase SDK loading / TanStack Query `staleTime` tuning (can follow independently).
- PostgreSQL indexes, locking, and daily housekeeping CronJob (owned by `optimize-postgres-and-housekeeping`).

## Affected Surfaces

- **Backend (`apps/backend`):** Additive, backwards-compatible response fields (`revision` on game mutations, `revision` in SSE `ready` event) and optional `?view=scoreboard` response projection on game mutation routes. No database migration required.
- **Android Phone & Wear OS (`apps/android`):** Shared `OkHttpClient` transport, R8 release minification, parallelized startup, WebP/JPEG avatar upload, Wear bridge SSE/warmUp/1-RTT fixes, and background-thread command persistence.
- **iPhone & Apple Watch (`apps/apple`):** Deduplicated competition watchers, SSE-first live sync, `URLCache` + `NSCache` avatars, off-main-actor SSE/storage I/O, immediate Apple Watch outbox delivery, and 1-RTT watch mutations.
- **Web (`apps/web`):** Consume `revision` on mutation responses and SSE `ready` events to skip redundant `GET /api/competitions/:id` refetches.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `watch-game-scoreboard`: Deliver watch point/correction/mode mutations immediately without blocking behind offer/snapshot reads, confirm watch mutations in a single phone-to-backend HTTP round trip, avoid redundant Bluetooth refresh storms on SSE connect or finished games, and persist watch outbox state off the UI thread.
- `competitions`: Advance client competition revisions directly from mutation responses and SSE `ready` events to avoid redundant snapshot refetches and duplicate live stream subscriptions while preserving strict reconciliation guarantees.

## Impact

- Cuts Apple Watch tap-to-confirmation from **3–5 sequential HTTP calls + 2–3 Bluetooth RPCs** down to **1 HTTP call + 1 Bluetooth RPC**.
- Cuts Wear OS tap-to-confirmation from **2 HTTP calls** (with brittle 850ms timeout) to **1 HTTP call**, eliminating the 20s SSE reconnect/Bluetooth storm and 60s `/api/health` polls.
- Cuts iPhone active-game SSE connections and idle polling traffic by **>80%** and enables persistent disk/memory avatar caching on both iOS and Android.
- Preserves full backwards compatibility with older app versions (all new API fields and `?view=scoreboard` are strictly additive/opt-in).
