# Tasks

## 1. Android phone

- [ ] 1.1 Add the Stats API client, repository, and state holder using the existing authenticated transport. Verify that opponent, pair, and cursor reads carry the correct scope and that late replies after account or opponent changes are discarded.
- [ ] 1.2 Add the registered-player Stats destination and render the opponent picker, record, recent form, and game pages. Verify loading, empty, retry, sparse-rate, and multiple-page states on the emulator.
- [ ] 1.3 Add the finished-game detail with a rally chart and accessible table. Wire the existing scoreboard destination and verify Back restores the selected game, opponent, and list page. Run `:mobile:assembleDebug` and `:mobile:lintDebug`.

## 2. Public showcase

- [ ] 2.1 Update Android Stats availability in the showcase and capture a native Stats screenshot with fictional players. Verify `/about` at desktop and phone widths.

## 3. End-to-end verification

- [ ] 3.1 With a pair that has more than ten finished games and some corrected points, compare Android and web totals and game progression against the same API. On Android, open an older saved game and return to Stats, then switch accounts and verify the previous account's data is cleared.
