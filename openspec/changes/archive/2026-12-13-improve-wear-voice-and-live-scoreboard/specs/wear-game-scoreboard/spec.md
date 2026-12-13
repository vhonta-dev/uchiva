# Spec Delta

## ADDED Requirements

### Requirement: Show the selected Wear game from confirmed state

Wear OS SHALL open the selected game from an authorized snapshot for that game and use the confirmed state returned with an accepted score action as soon as it arrives. Older snapshots SHALL never roll back a confirmed score, result, correction target, or dismissal.

#### Scenario: Open a saved game

- **WHEN** a player opens a game on a connected watch
- **THEN** the scoreboard shows the selected game's saved score and available actions without waiting for the next scheduled refresh

#### Scenario: A manual or voice point is confirmed

- **WHEN** the organizer's watch receives the confirmed game state for a point tapped or called on that watch
- **THEN** the score and available actions update without waiting for another read or live notification

#### Scenario: A write response is lost

- **WHEN** the watch cannot confirm an action or receives a response without a usable snapshot
- **THEN** the watch reconciles the selected game through an authorized refresh, retains the original action identity for any retry, and displays only confirmed state

#### Scenario: A response arrives after the scope changes

- **WHEN** a reply refers to a previous account, a different selected game, or an older saved revision
- **THEN** the watch discards it and keeps the current view

## MODIFIED Requirements

### Requirement: Announce switch hands on the watch

While either participant is viewing a live game on a connected Wear OS watch, the watch SHALL speak “Switch hands” when the saved combined score advances to a positive multiple of two points in a game to 11 or five points in a game to 21. The scoreboard edge SHALL pulse for about three seconds at the same boundary. Each boundary SHALL cue once per open view. The cue SHALL respect watch audio and animation settings and SHALL never be submitted as a voice command.

#### Scenario: Either participant crosses a boundary

- **WHEN** a game to 11 reaches 1–1 or a game to 21 reaches 3–2 while the watch is following the game
- **THEN** the watch plays one short cue and pulses the scoreboard edge without obscuring the score, including for a participant who cannot score
- **AND** the cue follows the Uchiha design system

#### Scenario: The same boundary is seen again

- **WHEN** a read is repeated, a point is undone and restored, or a reconnect returns the already reached score
- **THEN** the watch does not repeat the cue for that boundary

#### Scenario: The watch opens a saved score or the game ends

- **WHEN** the watch first opens a game, catches up after losing its connection, or reads a finished game
- **THEN** it shows the saved score without playing an old cue and clears any active reminder when the game ends

#### Scenario: Local speech is unavailable

- **WHEN** the boundary is reached and the watch has no usable local speech
- **THEN** the watch gives a brief vibration, shows the visual cue, and continues to show and accept the same game actions

#### Scenario: Animation is disabled

- **WHEN** the boundary is reached while the system has disabled animations
- **THEN** the watch shows a steady highlight for the same duration and exposes the switch-hands cue to assistive technology
