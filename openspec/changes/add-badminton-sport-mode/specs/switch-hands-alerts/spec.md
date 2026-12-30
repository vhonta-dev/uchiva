# switch-hands-alerts Delta Specification

## ADDED Requirements

### Requirement: Emit sport-specific in-match cues through one generalized cue contract

The backend and client sport engines SHALL emit a generalized `cue` (`"switch_hands"`, `"change_ends"`, or `null`) alongside a backwards-compatible `switchHands` boolean (`true` only for `"switch_hands"`). Table Tennis SHALL emit `"switch_hands"` under its existing rule; Badminton SHALL emit `"change_ends"` between Best-of-3 games and once at the deciding-game midpoint (`11` for target `21`; `8` for target `15`). Finishing a match SHALL never emit a cue.

#### Scenario: Badminton deciding-game midpoint triggers Change ends once

- **WHEN** Game 3 of a Best-of-3 Badminton match to 21 advances from `10–9` to `11–9`
- **THEN** the engine emits `cue = "change_ends"` (`switchHands = false`), and advancing to `11–10` or `12–9` clears the cue

#### Scenario: Badminton Best-of-1 triggers no Change ends cue

- **WHEN** a single-game (Best of 1) Badminton match to 21 advances through `11–9`
- **THEN** no `change_ends` cue is emitted

#### Scenario: Badminton Game 1 win triggers Change ends on transition

- **WHEN** Side 1 wins Game 1 (`21–18`) in a Best-of-3 Badminton match
- **THEN** the projected state advances to Game 2 (`0–0`) and emits `cue = "change_ends"`

## MODIFIED Requirements

### Requirement: Alert the opponent's device without the app

A participant SHALL be able to enable match alerts on a web device. After a saved point emits a non-null `cue`, the service SHALL send one best-effort Web Push notification titled **Switch hands** or **Change ends** to each enrolled device of the other match participants (excluding the actor). Delivery SHALL remain deduplicated on retries and never delay or fail the saved point.

#### Scenario: Enable alerts on an iPhone

- **WHEN** a signed-in participant opens the dashboard from the iPhone Home Screen and taps Enable switch-hands alerts
- **THEN** the device asks for notification permission, registers for alerts and shows that alerts are on

#### Scenario: A boundary point is saved

- **WHEN** the watch wearer's point reaches 1–1 in a Table Tennis game to 11 and the opponent has enabled alerts on their iPhone
- **THEN** the opponent's iPhone receives one notification titled Switch hands, and iOS shows it on the paired Apple Watch when the iPhone is locked and the watch is worn

#### Scenario: Retried or corrected points

- **WHEN** a point is retried with the same action ID, or a boundary is undone and reached again
- **THEN** the retry sends no second alert, and reaching the boundary again sends one new alert

#### Scenario: Delivery fails

- **WHEN** the push service rejects, throttles or times out a notification
- **THEN** the point stays saved, and a subscription the push service reports as expired is removed

#### Scenario: Turn alerts off

- **WHEN** the participant taps Turn off switch-hands alerts or signs out on that device
- **THEN** the service stops sending alerts to that device

#### Scenario: Unauthorized subscription

- **WHEN** an unregistered caller, or a player outside the game, registers a device or would otherwise receive an alert
- **THEN** the service rejects the registration and sends that device no alert for the game

#### Scenario: Badminton Change ends Web Push notification

- **WHEN** a saved point reaches the deciding-game midpoint (`11–9`) in a Best-of-3 Badminton match and another participant has alerts enabled on their web device
- **THEN** that device receives one notification titled **Change ends**, and retrying the same action ID sends no duplicate alert
