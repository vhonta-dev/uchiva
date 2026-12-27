# Google Play listing

| Field             | Value                                                           |
| ----------------- | --------------------------------------------------------------- |
| Name              | Uchiva - Play. Score. Achieve.                                  |
| Short description | Keep table tennis scores, track matches, and play with friends. |
| Type and category | App → Sports                                                    |
| Price             | Free                                                            |
| Support email     | info@vhonta.dev                                                 |
| Website           | https://uchiva.vhonta.dev/about                                 |
| Account deletion  | https://uchiva.vhonta.dev/delete-account                        |
| Privacy policy    | https://uchiva.vhonta.dev/privacy                               |

Use the same support address on the two public pages and verify both URLs before entering them in Play Console. [Privacy publication instructions](privacy-policy.md)

## Full description

Uchiva keeps live score and match history for table tennis on Android phones, tablets, and Wear OS.

Run competitions with friends, guest players, and operators. Play games to 11 or 21 points, track the next server, undo or redo anytime, and start a rematch or pick your next opponent right away.

Wear OS:
• Tap for your point, swipe left for your opponent’s, or hold to undo
• Start matches and switch opponents straight from your wrist
• Ambient wrist-down score sync, two-watch scoring, and switch-hands prompts

Android phone & tablet:
• Full-screen Courtside mode with screen lock and quick undo
• Friends-only live scoreboards, head-to-head stats, weekly trends, and rally-by-rally charts
• Light and Dark Mode support

Uchiva is free and open source. Sign in with Google or Apple to request your player profile and start playing.

## Initial release notes

First Uchiva test release for Android and Wear OS. Keep table tennis scores, manage competitions, and review match history. See who serves next, correct points, and use your paired watch for touch scoring. Sign in with an invited account on your phone before using the watch.

## Assets

Ready-to-upload Play Console graphics live under `docs/release/assets/google-play/`. All screenshots are built from real Android phone and Wear OS emulator captures with fictional players (`Maya`, `Alex`).

### App icon & feature graphic

- [App icon](assets/google-play/app-icon-512.png) — `512 × 512`, 32-bit RGBA PNG (`< 1 MB`)
- [Feature graphic (PNG)](assets/google-play/feature-graphic.png) / [Feature graphic (JPEG)](assets/google-play/feature-graphic.jpg) — `1024 × 500`, 24-bit RGB without alpha (`< 15 MB`)

### Phone screenshots (upload order)

Dimensions: **`1080 × 1920` px** (9:16 portrait, 24-bit RGB PNG without alpha, 5 slides — satisfies Play Console's 4+ slide promotional threshold).

1. [Live scoreboard](assets/google-play/phone/01-live-scoreboard.png)
   - Alt text: `Live table tennis scoreboard showing Maya leading Alex 8 to 6 with next-server indicator and undo controls.`
2. [Wear OS companion](assets/google-play/phone/02-wear-os-companion.png)
   - Alt text: `Android phone scoreboard paired with a round Wear OS watch displaying the same live 8 to 6 score.`
3. [Competitions](assets/google-play/phone/03-competitions.png)
   - Alt text: `Friday Table Tennis competition screen showing a live match and game setup for 11 or 21 points.`
4. [Head-to-head trends](assets/google-play/phone/04-head-to-head-stats.png)
   - Alt text: `Head-to-head stats screen comparing weekly wins between Maya and Alex with finished match results.`
5. [Rally progression](assets/google-play/phone/05-rally-progression.png)
   - Alt text: `Game progression chart scrubbing rally 17 of 19 with lead margins and key turning points.`

### 7-inch tablet screenshots (upload order)

Dimensions: **`1920 × 1080` px** (16:9 landscape, 24-bit RGB PNG without alpha, 5 slides — satisfies Play Console's `≥ 1080 px` per side and 4+ slide large-screen promotion requirements).

1. [Live scoreboard](assets/google-play/tablet-7/01-live-scoreboard.png)
   - Alt text: `Android tablet live table tennis scoreboard showing Maya leading Alex 8 to 6 with next-server indicator and undo controls.`
2. [Courtside mode](assets/google-play/tablet-7/02-courtside-mode.png)
   - Alt text: `Android tablet in full-screen landscape Courtside mode with Maya leading Alex 8 to 6, screen lock, and quick swap and undo bar.`
3. [Competitions](assets/google-play/tablet-7/03-competitions.png)
   - Alt text: `Friday Table Tennis competition screen on Android tablet showing a live match, roster standings, and match history.`
4. [Head-to-head trends](assets/google-play/tablet-7/04-head-to-head-stats.png)
   - Alt text: `Head-to-head stats screen on Android tablet comparing weekly wins between Maya and Alex with recent form and finished match results.`
5. [Rally progression](assets/google-play/tablet-7/05-rally-progression.png)
   - Alt text: `Game progression chart on Android tablet scrubbing rally 17 of 19 with lead margins and key turning points.`

### 10-inch tablet screenshots (upload order)

Dimensions: **`2560 × 1440` px** (16:9 landscape, 24-bit RGB PNG without alpha, 5 slides — matches the 7-inch set at QHD resolution for 10-inch tablets).

1. [Live scoreboard](assets/google-play/tablet-10/01-live-scoreboard.png)
2. [Courtside mode](assets/google-play/tablet-10/02-courtside-mode.png)
3. [Competitions](assets/google-play/tablet-10/03-competitions.png)
4. [Head-to-head trends](assets/google-play/tablet-10/04-head-to-head-stats.png)
5. [Rally progression](assets/google-play/tablet-10/05-rally-progression.png)

### Wear OS screenshots (upload order)

Dimensions: **`384 × 384` px** (1:1 square, 24-bit RGB PNG without alpha — strictly UI-only with no device frames, circular masking, or promotional text).

1. [Live scoreboard](assets/google-play/wear/01-live-scoreboard.png)
   - Alt text: `Wear OS live scoreboard showing Maya serving at 8 to 6 with touch scoring prompt.`
2. [Rematch or pick the next opponent](assets/google-play/wear/02-rematch.png)
   - Alt text: `Wear OS final score showing Maya’s 11–8 win and the Rematch and Next (3 free) buttons.`

Raw unframed emulator captures remain in `apps/web/src/pages/about/public/google-play/` (also published under `/google-play/` with the public site). [Play asset rules](https://support.google.com/googleplay/android-developer/answer/9866151) · [Wear screenshot guidance](https://developer.android.com/docs/quality-guidelines/wear-app-quality)

## Regenerating assets

To rebuild all Google Play and Apple App Store visuals from the checked-in captures and `design/uchiva/tokens.json`:

```sh
node design/uchiva/store-visuals.mjs
```

To recapture the raw emulator screenshots first, pair a Google Play-enabled phone AVD set to `1080 × 1920` with a round Wear AVD using Android Studio’s Wear OS pairing assistant. Install matching app builds, sign in through an invited staging account and seed a competition with fictional players. Capture the four phone screens, then capture the watch live scoreboard and final rematch screen. Use Android Studio’s **Play Store Compatible** screenshot mode on Wear, or capture raw emulator output and convert it to an opaque 24-bit PNG/JPEG. Verify the images at full size and inspect for private emails or test infrastructure names before upload.

```sh
adb -s PHONE_SERIAL exec-out screencap -p > phone-scoreboard.png
adb -s WEAR_SERIAL exec-out screencap -p > wear-scoreboard.png
# macOS JPEG conversion keeps the original dimensions.
sips -s format jpeg -s formatOptions 95 phone-scoreboard.png --out phone-scoreboard.jpg
sips -s format jpeg -s formatOptions 95 wear-scoreboard.png --out wear-scoreboard.jpg
```
