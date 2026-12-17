# Spec Delta

## ADDED Requirements

### Requirement: Receive and act on invitations on iPhone

The iPhone app SHALL show the signed-in recipient a non-blocking invitation notice during use and surface still-pending invitations on return to the foreground. The recipient SHALL be able to open the invitation's saved scoreboard or dismiss it. Other clients SHALL clear the invitation on reconciliation.

#### Scenario: An invitation arrives during another task

- **WHEN** a recipient receives an invitation while using the iPhone app
- **THEN** the app shows Open game and Dismiss without automatically leaving the current view

#### Scenario: An invitation is no longer pending

- **WHEN** the player opens or dismisses an invitation from another client
- **THEN** the iPhone and paired Apple Watch remove the stale offer when they refresh

### Requirement: Hand off an Apple Watch invitation to iPhone

The Apple Watch SHALL let a recipient hand off a pending invitation to the paired iPhone. The iPhone SHALL verify ownership before opening the exact saved game or presenting an action to open it when the phone becomes available.

#### Scenario: Open a saved invitation on iPhone from Apple Watch

- **WHEN** the watch user selects an eligible invitation and chooses to open it on iPhone
- **THEN** the paired iPhone opens or offers to open the exact saved scoreboard, including a result if the game has since finished

#### Scenario: The paired iPhone cannot confirm the invitation

- **WHEN** the iPhone is unreachable or cannot verify that the current player owns the invitation
- **THEN** the watch reports the failed handoff and does not expose protected game details to another account
