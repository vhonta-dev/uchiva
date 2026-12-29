# Spec Delta

## ADDED Requirements

### Requirement: Sustain long-lived competition event streams without redundant reads

The backend SHALL validate competition event stream subscriptions using lightweight authorization and existence checks rather than loading full competition game histories on connect. Event streams SHALL use a multi-minute lease aligned with the platform ingress timeout (capped by the caller's session expiry) and SHALL tolerate transient client TCP backpressure without disconnecting healthy mobile viewers.

#### Scenario: A client connects or renews a competition event stream

- **WHEN** an authorized viewer opens `GET /api/competitions/:id/events`
- **THEN** the backend verifies the caller and competition without executing the full competition detail query and maintains the stream up to the configured multi-minute lease or session expiry

#### Scenario: A mobile viewer experiences transient TCP backpressure

- **WHEN** `response.write()` signals temporary write-buffer backpressure while emitting a revision hint or heartbeat
- **THEN** the backend waits for buffer drain instead of immediately terminating the subscriber's stream
