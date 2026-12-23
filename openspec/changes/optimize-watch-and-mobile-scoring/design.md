# Design

## Context

Uchiva's paired watch scoring relies on a chain: `Watch (Wear OS / Apple Watch) -> Phone Bridge (Data Layer / WatchConnectivity) -> NestJS on GCE K3s -> Cloud SQL PostgreSQL`. Today, each hop introduces multiplicative round trips, main-thread disk/JSON work, and redundant polling loops originally written around Cloudflare's cold-starting containers and 2-minute execution ceilings.

## Goals / Non-Goals

**Goals:**
- Reduce watch point-confirmation latency to **1 Bluetooth round trip + 1 HTTPS request** on both Wear OS and Apple Watch.
- Eliminate background/foreground polling storms, duplicate SSE connections, and triple-fetch open / double-fetch write cycles across iPhone, Android, and Web.
- Move blocking disk persistence and SSE stream parsing off UI/main threads on watches and phones.
- Enable standards-based HTTP/2 connection pooling and disk caching on Android (`OkHttp`) and iPhone (`URLCache` + `NSCache`) aligned with the immutable avatar headers added in `optimize-postgres-and-housekeeping`.

**Non-Goals:**
- Changing watch gesture rules, offline outbox semantics, or server authority over scores/revisions.
- Breaking older installed Android/iOS/Watch builds during phased app-store rollouts.
- Replacing Data Layer / WatchConnectivity transport protocols with direct watch-to-internet networking.

## Contract & Boundary Changes

### 1. Backwards-Compatible Backend API Additions (`apps/backend`)

- **Mutation `revision` field:** Add `competitionRevision: number` (or `revision: number` alongside existing `CompetitionGame` fields) to the JSON response of:
  - `POST /api/competitions/:id/games`
  - `POST /api/competitions/:id/games/:gameId/rematch`
  - `POST /api/competitions/:id/games/:gameId/points`
  - `POST /api/competitions/:id/games/:gameId/undo`
  - `POST /api/competitions/:id/games/:gameId/redo`
  - `POST /api/competitions/:id/games/:gameId/scorer`
  - `POST /api/competitions/:id/games/:gameId/scoring-mode`
  - `POST /api/competitions/:id/games/:gameId/abandon`
  - `POST /api/competitions/:id/games/:gameId/dismiss`
  - Older clients ignore unknown JSON fields safely.
- **Single-RTT watch mutation projection (`?view=scoreboard`):**
  - When `?view=scoreboard` is passed on watch-invoked mutation routes (`points`, `undo`, `redo`, `scorer`, `scoring-mode`, `abandon`, `dismiss`), the backend returns the exact `WatchScoreboardResponse` (`{ revision, game, ... }`, matching `GET /api/competitions/:id/games/:gameId/scoreboard`) directly from the write transaction's committed state.
  - Failure handling: on `409` conflict (e.g. two-watch competing claim or stale undo target), continue returning the existing structured conflict payload (and compact current state when present) so watch reconciliation rolls back or refreshes cleanly without a separate fallback timeout.
- **SSE `ready` revision payload:**
  - `GET /api/competitions/:id/events` emits `event: ready\ndata: {"revision":<currentRevision>}\n\n` using the single-row revision check introduced in `optimize-postgres-and-housekeeping`.
  - Clients compare `ready.revision` against their saved `competition.revision`: if equal, they skip refetching `GET /api/competitions/:id`; if newer (or unknown), they reconcile immediately.

### 2. Apple Watch & iPhone (`apps/apple`)

- **Apple Watch (`WatchStore.swift`, `WatchLink.swift`):**
  - Split `sync()` into dedicated `deliverOutbox()` and `refreshSnapshot()` / `refreshOffers()` tasks.
  - Recording a point (`point()`) persists to the outbox on a dedicated serial background actor/queue (off `@MainActor`) and immediately invokes `deliverOutbox()` without waiting for `.offers` or `.snapshot`.
  - Poll `.offers` only when on the game-selection screen (never every 5s during an active game).
  - Rely on iPhone `WatchHint` pushes during active play, backing off fallback `.snapshot` polling from `2s` to `20s`.
  - Wrap `WCSession.sendMessageData` in a bounded timeout (e.g., `8s`) so stalled Bluetooth replies transition cleanly to retry/reconcile instead of hanging the outbox pump.
- **iPhone (`CompetitionStore.swift`, `CompetitionViews.swift`, `GameScoreboard.swift`, `APIClient.swift`, `PhoneWatchBridge.swift`, `UchivaApp.swift`, `Directory.swift`, `FirebaseSignIn.swift`):**
  - Replace per-view `.task { await store.watch(id) }` loops with ref-counted per-competition watcher ownership in `CompetitionStore` so navigating from `CompetitionDetailView` to `GameScoreboard` shares **one** SSE stream.
  - Disable 5s polling while SSE is connected and receiving heartbeats; enable 30s fallback polling only when SSE is disconnected, with capped exponential backoff (`1s -> 2s -> 4s -> 8s -> 30s`) on SSE errors.
  - Apply mutation responses (`committed` + `revision`) directly into `saved[id]` without triggering an immediate `GET /api/competitions/:id`; ignore SSE hints `<= saved[id].revision`.
  - In `PhoneWatchBridge.submit()`, send `?view=scoreboard` and publish the returned snapshot directly to the watch (1 HTTP call instead of 2); parallelize `activeGames()` and `invitations()` in `receive(.offers)` with `async let`.
  - In `UchivaApp.swift` / `PhoneWatchBridge.swift`, only POST `/api/competitions/watch-readiness` when readiness changes or approaches server TTL expiry (`> 10m` instead of every `60s`).
  - Switch `APIClient` from `URLSessionConfiguration.ephemeral` to `.default` with a bounded `URLCache` (e.g. `16 MiB` memory / `64 MiB` disk), preserving `httpShouldSetCookies = false` and `NoRedirect`, move SSE stream reading/decoding off `@MainActor`, add `NSCache` + in-flight task deduplication for avatars, parallelize `Directory.load()` with `async let`, and call `getIDToken(forcingRefresh: false)` right after fresh sign-in.

### 3. Wear OS & Android Phone (`apps/android`)

- **Wear OS & Phone Bridge (`WatchScoreboardBridge.kt`, `WatchScoreboardApiClient.kt`, `WatchScoreboardState.kt`, `PendingWatchCommand.kt`):**
  - Remove Cloudflare-era `warmUp()` (`GET /api/health` every 60s) and `STARTUP_GRACE_MILLIS = 30_000L`.
  - Fix `WatchScoreboardBridge.subscribe` so `CompetitionEvent.Ready` only pushes `changed` if `event.revision > lastKnownRevision` (never blindly forwarding `Ready` as `changed`).
  - Replace the 20-second `withTimeoutOrNull(20_000L)` SSE kill with a long-lived subscription bound to active watch interest (renewed cleanly by periodic watch heartbeat / cancelled on unbind or inactivity timeout, e.g. 10 minutes).
  - Pass `?view=scoreboard` on watch mutation endpoints so `WatchScoreboardBridge` confirms and returns the authoritative `WatchSnapshot` in 1 HTTP call (removing the secondary `GET /scoreboard` call and 850ms timeout).
  - Increase Wear live-game fallback poll from `4s` to `20s` when live push hints are active, and stop polling `/offers` every 4s while viewing a finished game.
  - Dispatch `PendingWatchCommandStore.write()` (`.commit()`) onto `Dispatchers.IO` with serialized ordering so gestures never block the UI thread while preserving durability before display/send.
- **Android Phone (`HttpTransport.kt`, `CompetitionEventStream.kt`, `CompetitionScreenState.kt`, `UchivaViewModel.kt`, `PlayerDirectoryState.kt`, `FirebaseSignIn.kt`, `build.gradle.kts`):**
  - Replace raw `HttpURLConnection` + `disconnect()` with a single shared `OkHttpClient` supporting HTTP/2 multiplexing, transparent gzip, coroutine cancellation (`suspendCancellableCoroutine` + `Call.cancel()`), and a bounded disk `Cache` (`32 MiB`) for immutable avatars.
  - Deduplicate concurrent avatar fetches per URL in `PlayerDirectoryState`, and encode cropped avatar uploads as `WEBP_LOSSY` (API 30+) / `JPEG` instead of lossless `PNG`.
  - Update `CompetitionScreenState` to apply returned `revision` on writes, skip `Ready` refetches when revision matches, stop triple-fetching on `openCompetition()`, and stop 30s polling on closed competitions.
  - Parallelize startup & directory loads (`me` followed by concurrent `competitions`, `players`, `friendships`, `invitations`), switch fresh sign-in to `getIdToken(false)`, and enable R8 (`isMinifyEnabled = true`, plus checked-in ProGuard/R8 keep rules for Firebase/Kotlin/JSON) on `mobile` and `wear` release builds.

### 4. Web Minimal Sync Alignment (`apps/web`)

- Update `apps/web/src/entities/competition/model/refresh.ts` and `use-competition-live.ts` to store `revision` returned from mutation responses (avoiding unconditional `scheduleCompetitionRefresh()` after every point) and compare `ready.revision` on SSE connect/reconnect before refetching.

## Data Ownership & Failure Handling

- NestJS and PostgreSQL remain the sole authority for scores, revisions, and permissions.
- Skipping a refetch on `ready` or post-mutation is strictly gated on `savedRevision >= eventRevision`: if any revision is missing, stale, or a response is lost (`409` or network error), clients fall back to full `GET /api/competitions/:id` / `GET /scoreboard` reconciliation exactly as before.
- Watches continue to persist every point intent durably before sending and preserve action IDs for idempotent replay on reconnect.

## Risks / Trade-offs

- **R8 release minification on Android:** Enabling `isMinifyEnabled = true` can strip reflected classes (Firebase Auth, Credential Manager, Compose/Wear Data Layer) if keep rules are incomplete; verify both debug and minified release APKs on emulator/device before tagging a Play release.
- **Mixed client versions during rollout:** Because `?view=scoreboard`, mutation `revision`, and `ready` JSON data are strictly additive/opt-in, older Android/iOS/Watch versions keep working seamlessly against the updated backend.
