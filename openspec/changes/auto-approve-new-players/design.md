## Context

Successful Firebase bootstrap gives an identity without a profile a short-lived registration grant. NestJS currently creates a pending player for that identity. The registration endpoint already exchanges a grant for an application session when the saved player is approved.

## Goals

- Put the approval default where NestJS creates the player so every client uses the same policy.
- Limit the approval policy to profile creation. Returning profiles keep their recorded moderation decisions.

## Decisions

- Insert new player rows as `approved` inside the existing identity transaction. This keeps grant validation and unique Firebase UID and email enforcement together. Applying approval on sign-in would also affect returning accounts and could undo moderation decisions.
- Reuse the existing session exchange. NestJS rechecks the grant and the player's approval and deletion state before issuing credentials. The exchange consumes the grant once, so concurrent uses of the same grant can establish only one session. A player who loses the successful response can sign in again to recover the existing profile.
- Keep the existing web cookie and native bearer responses. Web and Android already show registration copy that works with immediate access. Update the iPhone button and public web copy. Wear OS and Apple Watch continue to act through the paired phone's session.

## Risks / Trade-offs

- A verified account can start using Uchiva immediately. The owner can suspend it in `/admin/players` to revoke its sessions and prevent it from signing in again.

## Migration Plan

Deploy the backend and web copy through the existing container release. The existing PostgreSQL schema already supports approved profiles, so deployment only needs the application image. The iPhone button copy ships with the next iPhone build. If the application image is rolled back, it resumes creating pending profiles and previously approved players keep their saved status.
