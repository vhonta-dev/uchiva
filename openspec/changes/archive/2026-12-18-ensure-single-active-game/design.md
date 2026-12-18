# Design

## Context

The backend persists games and their actions in D1 atomic ordered batches. The watch transports relay authenticated phone requests and currently depend on a locally remembered creation and invitations.

## Decisions

- Add a participant-scoped active game read with identifiers, competition, players, and score. Use available games in open competitions. Return all live games for legacy overlap recovery. Transfer this result via each existing watch offers protocol; retain compatibility with older phones and servers where possible. Clearly distinguish a confirmed empty result from an unavailable request.
- Enforce global availability inside creation and reopening transactions. Check both player columns and exclude the game being corrected. The D1 write guard must prevent history and invitation side effects on failed attempts, including concurrent requests. Existing overlap rows remain available and no saved scores are discarded.
- Authorize abandonment for either participant and the competition organizer. Use the same terminal transition and history flow.
- Resolve latest invitations by recipient in saved creation order, including acknowledged and ended invitations when deciding which earlier invitations are superseded. Only expose the latest while its game is live and it is pending.
- Keep action identities scoped to account and game when selecting a different game. Continue using existing revision and acknowledgement handling.

## Migration Plan

Add an active-game index and database guards in a versioned D1 migration. Existing overlapping games remain accessible and can be abandoned individually before a new game is started. Deploy the migration before the new backend. Updated phone/watch pairs discover active games using the new optional offer fields.
