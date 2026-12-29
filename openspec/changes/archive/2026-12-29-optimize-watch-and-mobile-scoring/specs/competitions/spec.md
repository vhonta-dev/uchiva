# Spec Delta

## ADDED Requirements

### Requirement: Reconcile revisions without redundant snapshot refetches or duplicate streams

The backend SHALL return the saved competition revision on game mutation responses and in competition event stream `ready` notifications. Web, Android phone, and iPhone clients SHALL apply confirmed mutation responses and revision numbers in place, skip redundant snapshot refetches when an SSE `ready` revision matches the currently displayed revision, maintain at most one active live stream per watched competition on a device, and disable rapid fallback polling while the live stream is healthy.

#### Scenario: A player opens a competition and scores a point on Android phone, iPhone, or Web

- **WHEN** a client opens an open competition, establishes its live stream, and awards a point
- **THEN** the client shares one live stream for that competition (including across iPhone `NavigationStack` navigation between competition detail and scoreboard), applies the saved game and revision from the `POST /points` response directly, and does not issue redundant `GET /api/competitions/:id` refetches for the same revision

#### Scenario: A live stream reconnects with no missed changes

- **WHEN** a client's competition event stream reconnects and receives a `ready` event whose `revision` equals the client's saved revision
- **THEN** the client keeps its current snapshot without refetching the full competition

#### Scenario: A live stream reconnects after missed changes

- **WHEN** a client's competition event stream reconnects and receives a `ready` event whose `revision` exceeds the client's saved revision (or lacks a revision)
- **THEN** the client immediately refreshes the full saved competition snapshot
