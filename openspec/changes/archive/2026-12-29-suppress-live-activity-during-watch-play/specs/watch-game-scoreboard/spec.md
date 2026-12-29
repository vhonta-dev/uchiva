# Spec Delta

## ADDED Requirements

### Requirement: Keep Apple Watch scoring free from mirrored iPhone Live Activities

Under the default iPhone Live Activity policy, the paired iPhone app SHALL immediately end and suppress any iOS Live Activity for a game while the paired Apple Watch is actively viewing or scoring that game, so watchOS does not mirror a Smart Stack Live Activity panel over the native Apple Watch scoreboard. The iPhone app SHALL expose a persisted Live Activity preference allowing the user to choose **Off while using Apple Watch** (default), **Always on**, or **Off**.

#### Scenario: Player starts a game on iPhone and switches to Apple Watch

- **WHEN** a player starts a live game on iPhone (starting an iPhone Live Activity) and then opens that game on their paired Apple Watch under the default policy
- **THEN** the paired iPhone ends that game's Live Activity immediately
- **AND** subsequent live score updates from watch, phone, or server do not restart the Live Activity while the watch remains on that game

#### Scenario: Player plays strictly on iPhone without opening the watch app

- **WHEN** a player views or scores a live non-courtside game on iPhone without opening that game on a paired Apple Watch under the default policy
- **THEN** the iPhone displays and updates its Lock Screen and Dynamic Island Live Activity normally

#### Scenario: Player disables Live Activities completely on iPhone

- **WHEN** a player selects **Off** for Live Activities in the iPhone account menu
- **THEN** the iPhone ends any active Uchiva Live Activity immediately and starts no new Live Activities until the user changes the setting

#### Scenario: Player opts into keeping Live Activities on during watch play

- **WHEN** a player selects **Always on** for Live Activities in the iPhone account menu
- **THEN** the iPhone starts and updates its Live Activity during live non-courtside games even while the paired Apple Watch is open on that game

#### Scenario: Player leaves the game on Apple Watch and returns to iPhone

- **WHEN** the player leaves the game on Apple Watch (returning to Offers/Games) or signs out and later views a live game on iPhone
- **THEN** the iPhone clears watch suppression for the left game so iPhone-only viewing can display a Live Activity again under the default policy
