# Tasks

## 1. Backend Additive Contracts (`apps/backend`)

- [x] 1.1 Include competition `revision` in game write responses (`createGame`, `rematch`, `awardPoint`, `correctGame`, `takeOverScoring`, `updateScoringMode`, `abandonGame`, `dismissGame`).
- [x] 1.2 Add optional `?view=scoreboard` support on watch-callable game mutation routes (`points`, `undo`, `redo`, `scorer`, `scoring-mode`, `abandon`, `dismiss`) returning the authoritative compact `WatchScoreboardResponse` in 1 round trip.
- [x] 1.3 Emit `event: ready\ndata: {"revision":<n>}\n\n` from `GET /api/competitions/:id/events` using the lightweight revision lookup.
- [x] 1.4 Add backend integration tests in `deploy/` verifying `?view=scoreboard` responses, mutation `revision` accuracy, SSE `ready` revision payloads, and backwards compatibility when `?view=scoreboard` is omitted.

## 2. Apple Watch & iPhone (`apps/apple`)

- [ ] 2.1 Refactor `apps/apple/Watch/WatchStore.swift` & `WatchLink.swift`: decouple outbox delivery from `.offers`/`.snapshot` reads so points dispatch immediately; stop `.offers` polling while a game is selected; raise live-game fallback poll from `2s` to `20s`; move `WatchStorage.save()` off `@MainActor`; add a bounded timeout on `sendMessageData`.
- [ ] 2.2 Refactor `apps/apple/iPhone/Competitions/CompetitionStore.swift`, `CompetitionViews.swift`, and `GameScoreboard.swift`: deduplicate `watch(_:)` per competition ID across `NavigationStack`, stop 5s polling while SSE is healthy, add exponential backoff on SSE errors, apply mutation responses + `revision` in place, and skip `ready` refetches when revision matches.
- [ ] 2.3 Update `apps/apple/iPhone/Watch/PhoneWatchBridge.swift` and `UchivaApp.swift`: use `?view=scoreboard` for 1-RTT watch mutations, parallelize `activeGames()` + `invitations()` with `async let`, and stop unconditional 60s `POST /api/competitions/watch-readiness` spam.
- [ ] 2.4 Update `apps/apple/iPhone/APIClient.swift`, `Players/Directory.swift`, `Players/PlayersView.swift`, and `FirebaseSignIn.swift`: switch to `URLSessionConfiguration.default` + bounded `URLCache` (preserving no-cookies/no-redirect), move SSE parsing off `@MainActor`, add `NSCache` + in-flight avatar dedup, parallelize `Directory.load()`, and use `forcingRefresh: false` on fresh sign-in.
- [ ] 2.5 Update and run Swift tests (`swift test` in `apps/apple` and `PhoneWatchBridgeTests` / `WatchTests`).

## 3. Wear OS & Android Phone (`apps/android`)

- [ ] 3.1 Update `WatchScoreboardBridge.kt`, `WatchScoreboardApiClient.kt`, `WatchScoreboardState.kt`, and `PendingWatchCommand.kt`: remove `warmUp()` and `STARTUP_GRACE_MILLIS`, stop forwarding `CompetitionEvent.Ready` as `changed` when revision is unchanged, replace 20s SSE kill with keepalive-managed stream, use `?view=scoreboard` for 1-RTT watch mutations, raise Wear fallback poll to `20s`, stop `/offers` polling on finished games, and move `PendingWatchCommandStore` `.commit()` onto `Dispatchers.IO`.
- [ ] 3.2 Migrate `HttpTransport.kt` and `CompetitionEventStream.kt` to a shared `OkHttpClient` (HTTP/2 pooling, gzip, coroutine `Call.cancel()`, bounded disk `Cache` for immutable avatars).
- [ ] 3.3 Update `CompetitionScreenState.kt`, `UchivaViewModel.kt`, `PlayerDirectoryState.kt`, and `FirebaseSignIn.kt`: apply mutation `revision` and skip no-op `Ready` refetches, eliminate triple-fetch on competition open, stop 30s polling on closed competitions, parallelize startup/directory requests, deduplicate in-flight avatar fetches, compress avatar uploads as `WEBP_LOSSY`/`JPEG`, and switch fresh sign-in to `getIdToken(false)`.
- [ ] 3.4 Enable R8 (`isMinifyEnabled = true`) with verified keep rules in `apps/android/mobile/build.gradle.kts` and `apps/android/wear/build.gradle.kts`, then run `./gradlew :shared:test :mobile:testDebugUnitTest :wear:testDebugUnitTest :mobile:assembleDebug :wear:assembleDebug :mobile:lintDebug :wear:lintDebug` and verify a minified release build.

## 4. Web Sync Alignment (`apps/web`)

- [x] 4.1 Update `apps/web/src/entities/competition/model/refresh.ts` and `use-competition-live.ts` to apply mutation `revision` in place and skip `ready` refetches when revision matches.
- [ ] 4.2 Run `npm run check` and verify end-to-end live scoring across web, Android phone + Wear OS emulator, and iPhone + Apple Watch simulator (confirming 1 HTTP request per watch point, zero duplicate SSE streams, and consistent reconciliation on reconnect/conflict).
