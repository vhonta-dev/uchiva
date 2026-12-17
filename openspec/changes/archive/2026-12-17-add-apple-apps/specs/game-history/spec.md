# Spec Delta

## ADDED Requirements

### Requirement: Review the selected game's rally history on iPhone

The iPhone scoreboard SHALL show the selected game's saved rally progression using an accessible chart or equivalent ordered list. The history SHALL reflect saved corrections, keep each rematch's progression separate, and present an empty, loading, or retry state as applicable.

#### Scenario: Another device saves or corrects a rally

- **WHEN** another device confirms a point, undo, or redo while an iPhone viewer has the scoreboard open
- **THEN** the iPhone shows the updated saved score and effective rally progression upon reconciliation

#### Scenario: Reopen a game after a rematch

- **WHEN** a player opens an earlier game from the competition or Stats
- **THEN** the saved scoreboard and rally history are for the selected game, even when a rematch already exists
