# Design

## Context

The web Stats page already uses three authenticated reads and gets both the pair aggregates and game pages from NestJS. In the phone app, `PingPongViewModel` and `PingPongScreen` own navigation, the signed-in session provides credentials, and the competition state holder already opens a saved scoreboard by competition and game ID.

## Goals / Non-Goals

**Goals**

- Keep Android and web results consistent by consuming the same server-calculated data.
- Keep opponent, pagination, and detail navigation scoped to the signed-in account.

**Non-Goals**

- Porting the web's weekly and monthly trends, calendar, tempo, or other advanced panels in this change.
- Wear OS analytics or offline analytics persistence.

## Decisions

1. **Reuse the existing API.** The phone uses a dedicated Stats endpoint client and repository with the shared HTTP transport and the existing authenticated session. Call `GET /api/stats/opponents`, `GET /api/stats/head-to-head?opponentId=…&timeZone=…`, and `GET /api/stats/head-to-head/games?opponentId=…&before=…`. Supply the phone's IANA time zone and use the accepted response zone to format dates and rally times. The backend remains responsible for authorization, replay, thresholds, and cursor interpretation.
2. **Scope state to account and selection.** Keep loading, error, and cached-in-memory values in a Stats state holder. Cancel obsolete requests and check account, opponent, and cursor before accepting a response. Select the first eligible opponent by default, reset pagination on a new selection, and keep aggregate data separate from older pages. A page failure keeps the record visible and provides a retry for the same cursor. Account changes clear Stats state.
3. **Use native screens and stable IDs.** Compose renders the approved record, recent-form and finished-games layout. The game detail shows a step chart with both named players and an accessible rally table. Link to the existing competition scoreboard using the returned IDs. Back from a scoreboard opened from Stats restores the originating Stats game, selected opponent, and list page. Normal scoreboard navigation keeps using its existing entry path.

## Risks / Trade-offs

- A saved game can be reopened or corrected after its Stats page loads. Refresh the pair when returning from the saved scoreboard or on explicit reload, and surface unavailable games through the existing error states.
- The response includes metrics beyond the native screen. Parse the fields Android displays and keep unknown fields forward-compatible. This avoids a second stats API and duplicate analytics definitions.
