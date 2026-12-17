# Google Play listing draft

| Field             | Draft                                                                                                                            |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Name              | Uchiva - Play. Score. Achieve.                                                                                                   |
| Short description | Keep table tennis scores, track matches, and play with friends.                                                                  |
| Type and category | App → Sports                                                                                                                     |
| Price             | Free                                                                                                                             |
| Support email     | Choose a monitored public support address before completing the listing. Use a private channel for account and privacy requests. |
| Website           | https://uchiva.vhonta.dev/about                                                                                                  |
| Account deletion  | `https://uchiva.vhonta.dev/delete-account` once deployed and verified without the app.                                           |
| Privacy policy    | `https://uchiva.vhonta.dev/privacy` once the approved policy is deployed and accessible without sign-in.                         |

## Full description

Uchiva keeps score and saves match history for table tennis. Create a competition, invite players, and play games to 11 or 21 points. See who serves next, correct a point when needed, and start a rematch when the game ends.

Follow live scores on your Android phone or the web. Look up head-to-head results and review past games and rallies.

With the Wear OS companion, you can score from your wrist while your phone is paired and signed in. Tap for your point, swipe for your opponent’s, or hold to undo.

Uchiva is free and open source. The hosted service currently requires an invitation.

## Initial release notes

First Uchiva test release for Android and Wear OS. Keep table tennis scores, manage competitions, and review match history. See who serves next, correct points, and use your paired watch for touch scoring. Sign in with an invited account on your phone before using the watch.

## Assets

| Asset                      | File and status                                                                                                                                                                                                                                                                         |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 512 × 512 icon             | [Uchiva icon](../../apps/web/public/icons/icon-512.png). Existing full-square branded PNG with the original paddle.                                                                                                                                                                     |
| 1024 × 500 feature graphic | [Feature graphic](assets/feature-graphic.jpg). Uses the existing Uchiva icon and colors.                                                                                                                                                                                                |
| Phone screenshots          | [Scoreboard](../../apps/web/src/pages/about/assets/android-scoreboard.png) and [Head-to-head stats](../../apps/web/src/pages/about/assets/android-stats.png). Genuine 1080 × 2400 emulator captures with fictional players. Export as JPEG or RGB PNG for upload.                       |
| Wear OS screenshots        | [Scoreboard](../../apps/web/src/pages/about/assets/wear-scoreboard.png) and [Rematch](../../apps/web/src/pages/about/assets/wear-rematch.png). Genuine 384 × 384 captures with fictional players. Export as JPEG or RGB PNG, with square bounds, opaque background and no device frame. |
| Other form factors         | No separate tablet/foldable promotion assets prepared. Capture them on their corresponding emulator profiles if you choose to optimize the listing for those surfaces.                                                                                                                  |

Two actual screenshots are available per form factor. Phone captures meet the listing’s basic dimensions. For optional enhanced Play presentation, recapture 1080 × 1920 portrait on a 16:9 phone profile and add further distinct in-app screens. Wear OS requires at least one current square screenshot of at least 384 × 384 with neither a surrounding device frame nor masking. [Play asset rules](https://support.google.com/googleplay/android-developer/answer/9866151) · [Wear screenshot guidance](https://developer.android.com/docs/quality-guidelines/wear-app-quality)

To reproduce screenshots, pair a Google Play-enabled phone AVD with a round Wear AVD using Android Studio’s Wear OS pairing assistant. Install matching app builds, sign in through an invited staging account and seed a competition with sample names, for example Maya and Alex. Capture the phone scoreboard and head-to-head screen after recording a test game, then capture the watch live scoreboard and final rematch screen. Use Android Studio’s **Play Store Compatible** screenshot mode on Wear, or capture raw emulator output and convert it to an opaque JPEG. Verify the images at full size and inspect for private emails or test infrastructure names before upload. For production-config bundles, use the test track and purpose-built fictional accounts and competition.

```sh
adb -s PHONE_SERIAL exec-out screencap -p > phone-scoreboard.png
adb -s WEAR_SERIAL exec-out screencap -p > wear-scoreboard.png
# macOS JPEG conversion keeps the original dimensions.
sips -s format jpeg -s formatOptions 95 phone-scoreboard.png --out phone-scoreboard.jpg
sips -s format jpeg -s formatOptions 95 wear-scoreboard.png --out wear-scoreboard.jpg
```
