# Design

## Context

Migration 0011 cleared pre-cutover games. The remaining competition games have a saved result and sequenced commands and events. Point events carry the ISO timestamp set by NestJS when recording a request. Corrections can restore an original point after its timestamp, and device and voice latency can add noise to those times.

The active Wear voice and live scoreboard change concerns scoring interactions, selected-game snapshots, and event publishing. Analytics reads persisted results independently of those flows. The planned eyes-free Wear change can replace the timing source later through the analytics point-time accessor.

## Decisions

### Resolve the viewer before reading analytics

In `apps/backend`, the stats controller forwards the verified application identity to the stats service. The service calls `PlayersService.require` to resolve the registered viewer, then passes the player ID to the stats DAO. Each analytics read uses one Kysely statement through the private Worker D1 gateway. The opponent list joins only opponents from finished games. The detail read selects both player orders of the exact pair and joins correction commands and their original effects only for finished games. Missing authentication and registration use existing API errors. Unshared opponent IDs return empty analytics without disclosing the player's profile. Read failures use the usual API error and retry UI.

The data contract adds `GET /api/stats/opponents` for opponent IDs and display names and `GET /api/stats/head-to-head?opponentId=<uuid>&timeZone=<IANA>` for pair aggregates and the first game page. The latter includes the resolved time zone and returns null for rates or timings without sufficient observations. A pair with unfinished games receives the excluded count even when there are zero finished games.

Each game page includes up to ten entries with progression and a nullable `nextGameCursor`. Games are ordered by creation time and game ID, both descending. The web app passes a returned cursor to `GET /api/stats/head-to-head/games?opponentId=<uuid>&before=<uuid>` to fetch older games. The DAO resolves the cursor within the finished games of the authorized pair and limits the game selection before joining command history. A cursor outside the pair's finished games yields an empty page. The first read aggregates the full finished history, and overall run and comeback references include the competition ID so their links work from any page.

### Replay by event sequence and aggregate with explicit time rules

Share the existing correction replay and project timestamped rallies from original point effects. Calculate all statistics from ordered effective rallies. Sort results by game creation time and game ID. Use creation time for local calendar, ISO week, and calendar month. For sessions, order by the first effective point and compare it with the previous game's last point. Ignore equal or backward adjacent point times for interval metrics and omit intervals above three minutes. A gap of exactly three hours still belongs to the same session.

After correction replay, use Arquero windows partitioned by game to derive running scores, lead changes, rally runs, and point intervals in rally order. Roll up per-game metrics together and materialize progression rows for the requested page. Group per-player results for the overall record, game points, and comebacks. Use ordered windows to find win streaks and assign games to sessions, then summarize intervals and results by session position.

Derive local calendar fields with `Intl.DateTimeFormat`. Use Arquero to group and aggregate game counts, wins, and points by ISO week, month, weekday, and hour in memory, and to filter calendar buckets by sample size.

Ignore ties when counting transfers of a lead. The first point in the eventual winner's uninterrupted final lead is the turning point. Use the earliest game when equally large runs or deficits share an overall record. Apply the five-game threshold to overall rates and to the game count in each session position. Calendar buckets use their own three-game threshold. A zero denominator yields an unavailable rate.

### Use the existing web routes and theme

In `apps/web`, add a viewer-scoped Stats slice and route accessible by desktop sidebar and mobile menu. Use the browser zone, abortable TanStack Query requests, semantic tables, and Uchiha-themed SVG charts with text alternatives. The Games section tracks page cursors for Previous and Next, resets to the first page when the opponent changes, and handles page loading and retries in the section. The existing finished scoreboard can render the same progression chart from its already-authorized rally list, with no second read. The Worker application-session allowlist and NestJS shell handler include the new web route.

## Risks / Trade-offs

- Session and interval calculations use server arrival times. Label the timing limitation in the web view.
- The aggregate read grows with the pair's finished history. Returning a bounded game page limits progression payloads, and paging through older games reads only their histories. Render charts only when opened.

## Migration Plan

The feature uses existing D1 tables and indexes. Deploying the matching web and API builds exposes the new routes. Removing those builds rolls back analytics without a schema migration or data conversion.
