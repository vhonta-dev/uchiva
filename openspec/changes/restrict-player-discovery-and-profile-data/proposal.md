# Proposal

## Why

Approved accounts can currently download the shared player directory and fetch other players' avatar photos. Players need enough information to find someone by name, manage friendships, and set up games while keeping contact details and photos private.

## What Changes

- **BREAKING** Replace the global player list with bounded, authenticated display-name search on web, Android phone, and iPhone. Return player IDs and display names. Keep the viewer's own friendships and requests visible without requiring a search. The existing `GET /api/players` route returns the signed-in player and their active, approved accepted friends.
- Add display-name search to competition roster selection and show up to three frequent opponents from the organizer's completed games. Keep accepted-friend suggestions and retain selected players across searches.
- Keep other players' email addresses out of non-admin Uchiva API responses. Retain the caller's own verified email in verified self-account flows (session bootstrap, registration/approval, `/api/me`, profile and photo updates, and verified account-deletion options) and keep verified emails available to the owner through the existing moderation API.
- **BREAKING** Keep profile photo upload, replacement, and removal. Serve photos only through an authenticated image endpoint, to the player themselves or their accepted friends. Player records in normal API responses omit photo fields, and clients show initials or a default avatar when a photo is unavailable.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `player-registration` replaces global discovery, restricts profile photo visibility to self and accepted friends, and omits photo information from player records while preserving the caller's own verified email in self-account flows.
- `player-friendships` makes the relationship list self-contained and uses name search to find new connections.
- `competitions` uses name search for manual roster selection and offers frequent opponents alongside accepted friends.

## Impact

- NestJS player, session, friendship, competition, and account-deletion boundaries. The API enforces PostgreSQL-backed name search, rate limits, and photo authorization. Existing profile photos stay in private storage and are available through the authorized image route.
- Web, Android phone, and iPhone player profiles, relationship views, registration, and competition setup. The public account-deletion flow continues to confirm the matched account with its verified email.
- Wear OS and Apple Watch retain game and competition flows through their phones. Paired-device payloads carry scoped player IDs and names.
- Preserving the caller's verified email on self-account and registration responses and scoping `GET /api/players` maintains payload decoding compatibility for existing native clients while retiring the versioned avatar route at cutover.
