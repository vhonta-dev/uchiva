# watch-game-scoreboard Delta Specification

## ADDED Requirements

### Requirement: Render Badminton 2v2, Best-of-3, and court-side indicators cleanly on watches

Wear OS and Apple Watch SHALL render Badminton (`1v1` and `2v2`, Best of 1 and Best of 3) with stable wearer-side positioning, compact `2v2` side labels (`You & Alex`), Best-of-3 game pips, and `R`/`L` court badges. Wear OS SHALL keep the circular split court cleanly inset inside the outer dual-arc progress gauge with outer chord padding so text and pips never overlap the arcs. Apple Watch SHALL keep stacked cards clear of the clock and scroll dots.

#### Scenario: View a live 2v2 Best-of-3 Badminton match on Wear OS

- **WHEN** a wearer opens an active `2v2` Best-of-3 Badminton match at `1–1` games and `14–11` in Game 3 on Wear OS
- **THEN** the outer dual-arc bezel gauge shows progress toward `21`, the inset circular split court shows `You & Alex` (`14`, 1 filled pip, `R`) on the left and `Sam & Liam` (`11`, 1 filled pip) on the right with zero overlap against the bezel arcs, and the 6 o'clock pill shows serve status

#### Scenario: View a live 2v2 Best-of-3 Badminton match on Apple Watch

- **WHEN** a wearer opens the same match on Apple Watch
- **THEN** the top cranberry card shows `You & Alex`, `SERVES · R`, `14`, and game pips; the bottom dark card shows `Sam & Liam`, `11`, and game pips; and the bottom watchOS 26 Liquid Glass pill shows serve status

### Requirement: Display Change ends and match-win cues without obstructing watch scores

On both Wear OS and Apple Watch, in-match cues (`⇄ Switch hands` in Table Tennis, `⇄ Change ends` in Badminton) and confirmed match-win badges SHALL render in the **dedicated bottom status pill** paired with a soft inner rose rim pulse (or victory halo) and distinct haptic feedback—never as a center overlay obscuring the live scores.

#### Scenario: Reach Badminton midpoint 11 in Game 3 on Wear OS and Apple Watch

- **WHEN** a live Best-of-3 Badminton match advances to `11–9` in Game 3
- **THEN** both Wear OS and Apple Watch pulse the inner rose rim, play the distinct cue haptic once, and update the bottom status pill to `⇄ Change ends` while keeping `11` and `9` completely unobstructed

## MODIFIED Requirements

### Requirement: Operate the manual watch scoreboard

Wear OS and Apple Watch SHALL make the live scoring face one scoring surface for an eligible scorer. In `single` mode, tapping scores for the wearer's side (`1v1` or `2v2`) and swiping left scores for the opponent side. In `two-watch` mode (`1v1` or `2v2`), the configured gesture claims a point for the wearer's own side. Both watches SHALL run the shared `SportEngine` optimistically and reconcile via 1-RTT `?view=scoreboard`.

#### Scenario: Swipe between points and game actions

- **WHEN** either player opens a game on a round watch
- **THEN** the first page shows the wearer's side and opponent's side clearly
- **AND** swiping up opens the available management actions, game result and connection status on the second page, and swiping down returns to the points

#### Scenario: Score without looking

- **WHEN** the one-scorer mode is active and the scorer taps anywhere on the first page, then swipes right to left anywhere on it
- **THEN** the wearer's side score increases by one, then the opponent's side score increases by one, each as soon as the gesture ends

#### Scenario: Swipe in the wrong direction

- **WHEN** the scorer swipes left to right on the first page of a live game
- **THEN** no point is recorded, no confirmation plays, and the watch stays on the game

#### Scenario: Award and correct

- **WHEN** the scorer records a point, the point is saved, and the scorer swipes up and taps Undo
- **THEN** the latest saved point is removed once on watch, phone and web, and Finish remains on the management page

#### Scenario: Phone unreachable or result uncertain

- **WHEN** the paired phone disconnects while a point in a one-scorer game is unconfirmed
- **THEN** the watch shows how many points are waiting, keeps accepting scoring gestures while the queue has room and the game is live, and reconciles the queued points in order when the phone reconnects

#### Scenario: Return from the management page

- **WHEN** the management page stays open without input for 8 seconds during a live game outside deliberate gesture selection or confirmation
- **THEN** the watch returns to the first page so the next eligible scoring gesture reaches the points page

#### Scenario: Read-only viewer

- **WHEN** a participant who does not score a one-scorer game opens it
- **THEN** the score refreshes, gestures on the first page do nothing, and the management page offers Score from this watch for a game in progress

#### Scenario: Optimistic Badminton point crosses Game 1 boundary on Apple Watch

- **WHEN** the scorer taps to score at `20–18` in Game 1 of a Best-of-3 Badminton match on Apple Watch
- **THEN** the watch optimistically transitions to `1–0` games, `0–0` in Game 2, shows `⇄ Change ends` in the bottom glass pill with haptic cue, and reconciles cleanly with the 1-RTT server snapshot

### Requirement: Correct the current rally on either watch

In `two-watch` scoring (`1v1` or `2v2`), the live-face hold and release SHALL undo only the wearer's own eligible point. Management SHALL offer labeled Undo and Redo for eligible corrections (including either side's latest action for the organizer), supporting seamless rollback across Best-of-3 game boundaries.

#### Scenario: Undo a local point

- **WHEN** a player holds and releases with their point still pending and never sent
- **THEN** the watch removes that point locally and updates the displayed score
- **AND** the player can use the configured gesture to enter a point again

#### Scenario: Check an uncertain point

- **WHEN** a player holds and releases after their point was sent but its outcome is unknown
- **THEN** the watch checks whether that exact point saved before requesting an undo
- **AND** if the point was rejected or is no longer the latest eligible point, the watch explains that it could not undo it

#### Scenario: Use a labeled correction

- **WHEN** a player opens management after a saved undo, a newer rally, or a mode change
- **THEN** Undo and Redo reflect the latest authorized targets and identify the affected side
- **AND** only the organizer can redo an eligible undo performed by the organizer to correct the other side's point

#### Scenario: Undo a mistaken Game 1 winning point from Wear OS

- **WHEN** the organizer holds to undo immediately after Game 1 finished `21–18` and transitioned to Game 2 `0–0`
- **THEN** Wear OS submits the undo against the exact Game 1 winning action and reconciles back to Game 1 at `20–18`
