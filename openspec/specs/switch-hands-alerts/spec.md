# switch-hands-alerts Specification

## Purpose

Define when players switch hands and let the opponent receive an alert on a device with notifications enabled.

## Requirements

### Requirement: Decide switch hands with one rule

Every surface SHALL use one switch-hands rule for an in-progress game. The rule SHALL mark a boundary at every positive multiple of two combined points in a game to 11 and every positive multiple of five in a game to 21. From 10–10 in a game to 11 and from 20–20 in a game to 21, it SHALL mark a boundary at every point. The backend, phone and watch implementations SHALL pass the same shared table of test cases.

#### Scenario: Regular boundaries

- **WHEN** a game to 11 reaches 1–1, 2–0 or 3–1, or a game to 21 reaches 3–2 or 10–0
- **THEN** the rule marks a switch-hands boundary

#### Scenario: Between boundaries

- **WHEN** a game to 11 reaches 2–1 or a game to 21 reaches 4–2
- **THEN** the rule marks no boundary

#### Scenario: Deuce in a game to 11

- **WHEN** a game to 11 goes from 10–10 to 11–10, then to 11–11
- **THEN** the rule marks a boundary at each of those scores

#### Scenario: Deuce in a game to 21

- **WHEN** a game to 21 goes from 20–20 to 21–20
- **THEN** the rule marks a boundary

#### Scenario: Finished game

- **WHEN** a point finishes the game
- **THEN** the rule marks no boundary and no alert is sent

### Requirement: Alert the opponent's device without the app

A participant SHALL be able to enable switch-hands alerts on a device that runs only the web dashboard, such as an iPhone with the dashboard installed to the Home Screen. After a point is saved that reaches a boundary, the service SHALL send one switch-hands notification to each enabled device of the game's other participant. The player who recorded the point gets the cue on their own watch. Delivery SHALL be best effort and SHALL never delay or fail the saved point.

#### Scenario: Enable alerts on an iPhone

- **WHEN** a signed-in participant opens the dashboard from the iPhone Home Screen and taps Enable switch-hands alerts
- **THEN** the device asks for notification permission, registers for alerts and shows that alerts are on

#### Scenario: A boundary point is saved

- **WHEN** the watch wearer's point reaches 1–1 in a game to 11 and the opponent has enabled alerts on their iPhone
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
