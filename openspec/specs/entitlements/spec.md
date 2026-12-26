# entitlements Specification

## Purpose

Let Uchiva persist and manage feature access for approved accounts while preserving the community experience across clients.

## Requirements

### Requirement: Maintain a capability catalog and tier composition

The system SHALL persist capabilities and tiers with unique, stable keys. The Uchiva owner SHALL be able to list and create capabilities and tiers, edit their display metadata, and add or remove a capability from a tier without deploying the app. A capability SHALL grant access only where a shipped feature evaluates that key.

#### Scenario: Change a tier's capabilities

- **WHEN** the owner adds an existing capability to a tier or removes it from the tier
- **THEN** the new composition is visible on the next read and takes effect on the next eligibility evaluation for its assignees

#### Scenario: Prepare a future capability

- **WHEN** the owner adds a capability for a feature that has yet to ship
- **THEN** the owner can include it in a tier and the entry exposes no new functionality by itself

#### Scenario: Reject an invalid mapping

- **WHEN** the owner requests a mapping to an unknown tier or capability
- **THEN** the system rejects the request and preserves the saved catalog

### Requirement: Manage account tier assignments

The Uchiva owner SHALL be able to list, add, update the optional expiry of, and revoke explicit tier assignments for an existing Uchiva account. The server SHALL evaluate effective capabilities as the union of the default tier and the account's unexpired, unrevoked assignments.

#### Scenario: Use the same account across clients

- **WHEN** the owner assigns a tier to a player
- **THEN** subsequent backend evaluations for that account use the assignment regardless of the app used to sign in

#### Scenario: An overlapping assignment ends

- **WHEN** a tier assignment expires or is revoked and a different active tier still grants the same capability
- **THEN** the account continues to have that capability

#### Scenario: The final assignment ends

- **WHEN** the last assignment granting a capability expires or is revoked and Free does not grant that capability
- **THEN** the next evaluation denies access to that capability

### Requirement: Preserve the free experience

Every approved account SHALL automatically receive a protected Free tier and retain access to all existing functionality subject to its existing authorization. The owner SHALL be able to add capabilities to Free. The system SHALL protect the tier and its required baseline capabilities from removal.

#### Scenario: An approved account has zero explicit assignments

- **WHEN** that player opens Stats or uses existing competitions, scoring, or history on a supported client
- **THEN** their existing workflows remain available under the same resource permissions, including existing head-to-head analytics

#### Scenario: The owner attempts to remove a required Free capability

- **WHEN** the owner requests removal of the baseline head-to-head capability from Free
- **THEN** the operation fails and eligible players can still use Stats

### Requirement: Evaluate capabilities independently of approval and authorization

The server SHALL use its saved entitlement state after verifying the account's current session and approval for protected features. Entitlements SHALL leave resource authorization in effect. A request SHALL gain no entitlement from client-supplied tier or subscription claims.

#### Scenario: An account with an assignment is pending or suspended

- **WHEN** the account attempts to access a protected feature
- **THEN** existing approval and session rules deny access
- **AND** the tier assignment leaves approval status unchanged

#### Scenario: A player lacks permission to act on a game

- **WHEN** an approved player with an active tier attempts a scoring or organizer action outside their allowed role
- **THEN** the existing game authorization denies the action

#### Scenario: The client claims an extra capability

- **WHEN** the client sends a tier name or subscription claim in a request
- **THEN** effective access is based on server-side tier composition and assignments

### Requirement: Restrict and audit entitlement administration

Entitlement administration SHALL require the existing approved Uchiva owner identity. Successful changes to catalog records, mappings, and explicit assignments SHALL record the actor, action, affected record, and server time. An accepted mutation and its audit entry SHALL commit together.

#### Scenario: A player tries to change an assignment

- **WHEN** an approved non-owner requests an entitlement administration action
- **THEN** the system denies it and preserves the saved configuration

#### Scenario: An owner retries a change

- **WHEN** an identical request follows a successfully committed change with the same desired state
- **THEN** the end state is unchanged and no duplicate mutation is recorded
