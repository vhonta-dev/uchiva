# Spec Delta

## ADDED Requirements

### Requirement: Recheck game visibility through the paired phone

Wear OS and Apple Watch SHALL use the paired phone's signed-in viewer for game visibility and continue applying watch eligibility rules. The phone SHALL relay only authorized game offers, snapshots, and handoffs. When the phone confirms a game is unavailable to the viewer, both devices SHALL clear the watch's remembered snapshot for that game and stop displaying or replaying actions for it.

#### Scenario: Non-friends play a watch-eligible game

- **WHEN** a signed-in participant plays a watch-eligible game against a registered competitor who is not their friend
- **THEN** the paired watch can discover and open their own game and use their eligible scoring controls

#### Scenario: A remembered game becomes unavailable

- **WHEN** a paired phone confirms that the last selected watch scoreboard is hidden or missing
- **THEN** the watch stops displaying that scoreboard, discards pending actions for it, and offers an unavailable state or another authorized game

#### Scenario: The connection drops during authorized scoring

- **WHEN** the watch temporarily loses its phone connection without receiving a confirmed denial
- **THEN** it retains authorized scoring and retry state under the existing offline scoring rules
- **AND** the phone rechecks access before relaying actions or sending a new snapshot on reconnect
