# Spec Delta

## ADDED Requirements

### Requirement: Reconcile competitions after participant deletion

When an account enters deletion, affected games and invitations SHALL become unavailable for play. Cleanup SHALL remove the deleted player's roster entries and matches, preserve unaffected games, and publish saved revisions for changed competitions. Web, Android phone, and Wear OS SHALL reconcile when a selected game becomes unavailable.

#### Scenario: An affected game is open

- **WHEN** a player views or tries to score a game involving an account pending deletion
- **THEN** the service rejects the write and the app clears the unavailable selection when it refreshes
- **AND** remaining players can keep scoring unaffected games in the same open competition

#### Scenario: A device missed the change

- **WHEN** a phone or paired watch reconnects with a queued action for an affected game
- **THEN** the action cannot create a point and the app reconciles with the remaining saved games

### Requirement: Resolve competition ownership on account deletion

A departing organizer SHALL be offered an optional transfer to an eligible remaining roster member. The system SHALL recheck eligibility when applying the handoff. If there is no eligible successor, it SHALL close the competition and preserve unrelated saved results that do not identify the deleted account.

#### Scenario: The organizer selects an eligible successor

- **WHEN** the departing organizer confirms deletion with a successor who is still an active roster member at handoff
- **THEN** the successor becomes the organizer, the competition remains open, and unaffected games can continue

#### Scenario: No eligible successor is available

- **WHEN** the departing organizer skips transfer or the chosen successor is no longer eligible
- **THEN** deletion proceeds and the competition closes with unrelated completed results still accessible
- **AND** any unaffected live games in that competition end through normal closure behavior
