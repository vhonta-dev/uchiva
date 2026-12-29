# Spec Delta

## ADDED Requirements

### Requirement: Prune expired session and readiness records during housekeeping

Uchiva SHALL prune expired or revoked application sessions, consumed refresh tokens, expired registration grants, expired session recovery challenges, expired deletion tombstones, and expired watch readiness rows during scheduled housekeeping while preserving active sessions and recent replay-detection windows.

#### Scenario: Scheduled housekeeping runs with expired credentials

- **WHEN** the daily housekeeping worker runs after sessions, registration grants, recovery challenges, or tombstones have passed their expiry and retention grace windows
- **THEN** the worker removes those expired records in bounded batches without interrupting active user sessions or revoking valid refresh chains
