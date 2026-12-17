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

Uchiva keeps score and saves match history for table tennis. Create a competition, invite players, and play games to 11 or 21 points. See who serves next, correct a point when needed, and start a rematch when the game ends.

Follow live scores on your Android phone or the web. Look up head-to-head results and review past games and rallies.

With the Wear OS companion, you can score from your wrist while your phone is paired and signed in. Tap for your point, swipe left for your opponent’s, or hold to undo.

Uchiva is free and open source. The hosted service currently requires an invitation.

## Initial release notes

First Uchiva test release for Android and Wear OS. Keep table tennis scores, manage competitions, and review match history. See who serves next, correct points, and use your paired watch for touch scoring. Sign in with an invited account on your phone before using the watch.

## Assets

- [Uchiva icon](../../apps/web/public/icons/icon-512.png), 512 × 512
- [Feature graphic](../../apps/web/src/pages/about/public/google-play/feature-graphic.png), 1024 × 500
- Phone screenshots in upload order
  1. [Live scoreboard](../../apps/web/src/pages/about/public/google-play/phone-scoreboard.png)
  2. [Competition](../../apps/web/src/pages/about/public/google-play/phone-competition.png)
  3. [Head-to-head stats](../../apps/web/src/pages/about/public/google-play/phone-stats.png)
  4. [Game progression](../../apps/web/src/pages/about/public/google-play/phone-game-progression.png)
- Wear OS screenshots
  1. [Live scoreboard](../../apps/web/src/pages/about/public/google-play/wear-scoreboard.png)
  2. [Rematch](../../apps/web/src/pages/about/public/google-play/wear-rematch.png)

The feature graphic and screenshots are ready to upload as 24-bit RGB PNGs without transparency. The four phone screenshots are 1080 × 1920, and the Wear OS screenshots are 384 × 384. All screenshots show the app with fictional players. After the public site is deployed, the files are available under `/google-play/`. [Play asset rules](https://support.google.com/googleplay/android-developer/answer/9866151) · [Wear screenshot guidance](https://developer.android.com/docs/quality-guidelines/wear-app-quality)

To reproduce screenshots, pair a Google Play-enabled phone AVD set to 1080 × 1920 with a round Wear AVD using Android Studio’s Wear OS pairing assistant. Install matching app builds, sign in through an invited staging account and seed a competition with fictional players. Capture the four phone screens, then capture the watch live scoreboard and final rematch screen. Use Android Studio’s **Play Store Compatible** screenshot mode on Wear, or capture raw emulator output and convert it to an opaque JPEG. Verify the images at full size and inspect for private emails or test infrastructure names before upload. For production-config bundles, use the test track and purpose-built fictional accounts and competition.

```sh
adb -s PHONE_SERIAL exec-out screencap -p > phone-scoreboard.png
adb -s WEAR_SERIAL exec-out screencap -p > wear-scoreboard.png
# macOS JPEG conversion keeps the original dimensions.
sips -s format jpeg -s formatOptions 95 phone-scoreboard.png --out phone-scoreboard.jpg
sips -s format jpeg -s formatOptions 95 wear-scoreboard.png --out wear-scoreboard.jpg
```
