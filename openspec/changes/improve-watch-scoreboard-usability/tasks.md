# Tasks

## 1. Watch interfaces

- [x] 1.1 Add large gesture selection rows with a stable selected state and deliberate navigation on Apple Watch and Wear OS.
- [x] 1.2 Highlight the serving row using shared Uchiva tokens, preserve the wearer-first layout and stable score positions, including ambient behavior.
- [x] 1.3 Clarify scoring permissions and prioritize status feedback without covering scores.

## 2. Verification

- [x] 2.1 Build both native watch targets and run tests/lint.
- [x] 2.2 Verify selection, reconciliation and live score face at native watch sizes with fictional players.
- [x] 2.3 Update affected public showcase copy and screenshots and verify desktop and phone widths.

The Wear OS emulator confirmed the selector stayed open through its previous timeout, saved Swipe, and returned to actions. The Apple Watch simulator showed both full-width choices and the selected checkmark. The scoreboard screenshots use fictional scores rendered by temporary isolated builds of the actual native views. Both public showcase widths were checked. Full paired-device verification remains in the lifecycle change.
