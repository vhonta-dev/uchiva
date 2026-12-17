# Design

## Context

The web and phone already call the competition rematch route. The backend creates a child game, invitation and history link in an ordered D1 batch, but gives each request a fresh game ID and currently permits multiple children. The Wear bridge handles points and management commands and shows the exact authorized game from a compact snapshot. It needs a successor reference to distinguish a rematch from a dismissal or an unrelated game.

## Goals / Non-Goals

**Goals**

- Preserve the saved result and make one logical rematch converge to one direct successor across watch, phone and web.
- Let a watch scrolling from the final score reach Finish without submitting a rematch.

**Non-Goals**

- Automatic game creation or navigation to an unrelated active game.

## Decisions

1. **Make the existing API safe to retry.** Extend the rematch route to accept an optional client action UUID and expected source history version. Updated clients send both. Preserve older callers that omit them, with an atomic single-successor guard for every caller. Reuse an accepted action after verifying its account, source and payload before evaluating the current terminal state. An existing successor can satisfy another valid request for that source. Return the committed child game and its creation revision. Reuse the saved child's identity for retry recovery, and never publish a second create event for a read of an existing successor.
2. **Enforce creation in the same D1 batch.** NestJS checks organizer and roster authority, source result, expected version when supplied, and open competition. The DAO conditionally inserts only if those conditions still hold and the source has no direct successor. Keep the winning result, child, invitation, history link, and revision consistent under concurrent rematch, correction, and closure. Gate history and invitation writes on a newly inserted child. Preserve any historical multiple direct children and use the earliest saved one as the canonical retry or follow target. This permits rolling out the guard without a uniqueness migration that would invalidate historical data.
3. **Carry an explicit rematch reference over the existing Data Layer.** Add a Rematch command with the original source scope, action ID and expected history sequence. The paired phone forwards it through its signed-in session and returns the saved successor ID and creation revision with the echoed action ID. Add optional `canRematch` and successor ID and creation revision to the authorized watch snapshot. Persist the watch command until the child is confirmed and the request is resolved. Scope replies and navigation to the phone account, source, and current view generation. An older phone or backend lacks the capability fields, so the watch hides the action and continues reading the source.
4. **Follow only a newly observed successor.** Below the confirmed score, render Rematch as a compact button on the stacked navy face, leaving the pager and upward swipe available. On a tap, mark the action pending and open the exact child after confirmation. Other participant views follow a successor newer than the source view's opening revision. If both dismissal and rematch arrived while a view was disconnected, honor the first applicable transition by revision. Reopening an older source deliberately captures a new baseline. Phone and web consult the saved successor for retry and available actions and keep their current live refresh flow. Reuse the existing invitation so a participant who was elsewhere can open the same game normally.

## Risks / Trade-offs

- The final point can be visible on a watch before the backend confirms it. Keep Rematch unavailable during this period and when the later saved state reopens the game.
- Older clients can still show a redundant button on a historic source. The backend resolves the canonical saved child. Roll out the backend before the phone and watch. In combination with serve tracking, the guarded creation must assign first serve only for a newly saved successor.
