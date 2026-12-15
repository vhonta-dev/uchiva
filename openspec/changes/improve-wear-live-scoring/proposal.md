# Proposal

## Why

The watch's two color-filled halves look like separate score targets even though the entire live face is intended to accept scoring gestures. A scorer also needs a quick way to undo a point without paging away from the score.

## What Changes

- Show stacked player rows and large scores on one Uchiha navy watch face.
- Verify and enforce whole-face scoring for an eligible scorer. A tap awards the wearer's point and a right-to-left swipe awards the opponent's point.
- Add a deliberate hold to undo the latest eligible rally point. Keep the labeled management controls and reconcile uncertain point writes before undoing them.

## Capabilities

### New Capabilities

### Modified Capabilities

- `wear-game-scoreboard` changes the live presentation and adds hold-to-undo alongside the existing point gestures.

## Impact

The Wear target changes its scoreboard, gesture recognition, and persisted point queue. Corrections still use the paired Android phone and the existing NestJS command contract. The Android phone and web continue to reflect saved scores and corrections. The public showcase needs a refreshed watch screenshot. There is no backend or database migration.
