# Proposal

## Why

Approved accounts can currently download the shared player directory and fetch other players' avatar photos. Players need enough information to find someone by name, manage friendships, and set up games while keeping contact details and photos private.

## What Changes

- **BREAKING** Replace the global player list with bounded, authenticated display-name search on web, Android phone, and iPhone. Return player IDs and display names. Keep the viewer's own friendships and requests visible without requiring a search.
- Add display-name search to competition roster selection and show up to three frequent opponents from the organizer's completed games. Keep accepted-friend suggestions and retain selected players across searches.
- **BREAKING** Remove emails, photo data, and photo references from non-admin Uchiva API responses, even for the viewer's own profile and accepted friends. Keep verified emails available to the owner through the existing admin API for moderation.
- **BREAKING** Retire player photo reads and uploads. Render initials or the default avatar on player surfaces and let players remove their stored photo. Keep paired watches on scoped match and roster data.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `player-registration` replaces global discovery and photo display, and limits profile and registration responses.
- `player-friendships` makes the relationship list self-contained and uses name search to find new connections.
- `competitions` uses name search for manual roster selection and offers frequent opponents alongside accepted friends.

## Impact

- NestJS player, session, friendship, competition, and account-deletion boundaries. The PostgreSQL search and rate limit are enforced by the API. Existing private avatar objects stay inaccessible and can be removed through the existing cleanup path.
- Web, Android phone, and iPhone player profiles, relationship views, registration, and competition setup. The public account-deletion flow removes its dependency on API-returned email and still confirms the matched account.
- Wear OS and Apple Watch retain game and competition flows through their phones. Verify neither bridge leaks retired profile fields.
- Older native clients may fail to decode registration or profile responses or load roster choices after cutover. Coordinate the breaking contract with updated clients.
