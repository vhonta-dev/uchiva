# TODO

- [ ] Add background push notifications on Android. The app now checks for invitations every 5 seconds while open.
- [x] Center the web app’s sign-in screen.
- [ ] Investigate why Wear OS feels slower than phone or web, including paired-device confirmation latency.
- [x] Add an animated perimeter wave to both watches when players switch hands.
- [x] Add a tasteful game-win celebration on both watches for the winner, with optional haptic feedback.
- [ ] Remove defensive former-Cloudflare-Worker header stripping (`x-ping-pong-*`, `cf-access-jwt-assertion`) from `ApplicationSessionGuard` and `identity.ts` once no longer needed.
- [ ] Migrate HS256 application-session JWT `iss` (`ping-pong`) and `aud` (`ping-pong-api`) claims in `access-token.ts` to Uchiva identifiers (requires coordinated rollout / session reset).
- [ ] Migrate Wear OS Data Layer paths `/ping-pong/scoreboard/v1` and `/ping-pong/invitations` to Uchiva paths (requires coordinated phone and watch release).
- [ ] Plan a separate PostgreSQL enum migration for closed sets such as account approval, roster roles, game status, and scoring modes. Verify existing labels and preserve API strings and query behavior.
