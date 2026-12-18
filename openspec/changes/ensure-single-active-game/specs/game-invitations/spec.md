## ADDED Requirements

### Requirement: Supersede obsolete invitations

A signed-in recipient SHALL see at most their latest invitation. A newer invitation SHALL supersede all earlier invitations permanently. A terminal game SHALL have no pending invitation notice. Opening or dismissing the current invitation SHALL clear the notice without revealing an older invitation. Saved scoreboards SHALL remain available through their competitions.

#### Scenario: Multiple games were started for testing

- **WHEN** a player has several historical pending invitations
- **THEN** only the latest invitation can appear, provided its game is still in progress

#### Scenario: The latest invitation is dismissed or its game ends

- **WHEN** the current invitation is acknowledged or its game becomes terminal
- **THEN** no previous invitation reappears
