# Proposal

## Why

Uchiva players can register an account and currently have no way to delete it. Before inviting Google Play testers, they need a verified deletion path they can reach from Android and from the web after uninstalling.

## What Changes

- Add **Delete account** to the Android account controls and a public `/delete-account` page. Use the same signed-in browser confirmation from either entry. Provide a monitored support route for ownership verification when the player cannot sign in.
- Record one durable job for the verified account, revoke application sessions, and stop new account activity at acceptance. Run deletion in bounded background batches with safe retries across D1 and R2.
- Delete the profile, email, avatars, session and registration material, friendships, invitations, push subscriptions, roster links, and the player's matches and identifying history. Remove an affected match if its history cannot be kept without identifying the player. Preserve unrelated matches and keep them playable during cleanup.
- Let a departing organizer choose an eligible remaining roster member to take over. When no eligible successor is designated at confirmation, close the affected competition and preserve unrelated completed results. The option to transfer ownership does not delay a confirmed deletion request.
- Update the public privacy policy draft, Data Safety worksheet, Play listing, release checklist, and showcase alongside `remove-voice-scoring`. Document verified backup, log, and provider handling before approving the policy or inviting testers.

## Capabilities

### New Capabilities

- `account-deletion` defines ownership verification, request acceptance, background erasure, and retry behavior.

### Modified Capabilities

- `application-sessions` ends all of an account's active access when its deletion request is accepted.
- `competitions` defines what happens to affected games and competitions when a participant or organizer requests deletion.
- `game-history` allows personal game records to be erased while retaining replay and correction behavior for unaffected matches.

## Impact

- The Android account and browser flows use the existing Uchiva authentication boundaries. Wear OS clears an unavailable account or game through the paired phone and saved-state reconciliation.
- NestJS owns deletion and competition changes through its private D1/R2 gateways. A Cloudflare Worker schedule drives a bounded processor independently of page requests and live scoring.
- Tests use isolated D1 and R2 data and cover concurrent scoring, ownership, and retries. The follow-up leaves Cloudflare deployment and Google Play publishing for a later authorized release operation.
