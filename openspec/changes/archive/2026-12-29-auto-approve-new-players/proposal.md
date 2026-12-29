## Why

New players currently wait for the owner after completing verified sign-in and creating a profile. Automatic approval lets them play immediately while the owner can suspend accounts used for bots or other abuse.

## What Changes

- Approve a newly created player profile after verified Google or Apple sign-in and issue an Uchiva session in the registration response.
- Preserve existing account statuses and let the owner suspend and reinstate accounts from web administration.
- Update the public joining instructions and the iPhone profile creation button to reflect immediate access.

## Capabilities

### New Capabilities

### Modified Capabilities

- `player-registration` enables new verified players to create an approved profile on web, Android phone, and iPhone.
- `application-sessions` issues a session on registration and preserves the restrictions for existing unapproved or suspended accounts.

## Impact

- The NestJS registration workflow stores the new profile as approved in PostgreSQL. The existing schema and client API response formats support this change.
- The web and Android registration forms already use neutral registration copy. The iPhone form and web showcase get updated copy.
- Wear OS and Apple Watch continue to use their paired phone sessions under the existing pairing contracts.
