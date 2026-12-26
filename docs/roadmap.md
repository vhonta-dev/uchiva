# Uchiva product roadmap

## 1. Community

Keep the existing table tennis experience free for approved accounts, including hosting free-form competitions, guest and operator play, courtside and paired-watch scoring, game history, and existing head-to-head analytics. Continue owner-managed approval, monitor infrastructure costs, collect feedback, and provide approved review accounts with fictional opponents. Use the entitlement foundation to stage future capabilities.

## 2. Sports and analytics

Use player demand to choose the first additional sport and its rules. Share competition and game lifecycle code. Persist sport, ruleset version, and match format when the second sport or a new format makes them necessary. Keep existing table tennis history readable with its original rules. Candidate sports include tennis, badminton, padel, squash, and pickleball.

Build match insights and shareable recaps from saved game results, effective rallies, original point times, and corrections. Derive service when the recorded first server and rules permit it. Consider sport-specific serve and side-switch reminders, timers, and watch haptics.

Start ratings per sport with Elo and consider Glicko when rating uncertainty matters. Start live win probability from the current score and match rules with equal-skill assumptions. Distinguish set and match estimates for formats that have both. Progress to rating-aware estimates, point-level models, and personalized models as the data supports them. Version models and evaluate their calibration with Brier score and log loss.

## 3. Tournaments and clubs

Pilot one tournament format and preserve free participation for invited competitors. Candidate formats include round robin, single and double elimination, and groups followed by playoffs. Add brackets, standings, invitations, and live results as demand warrants. Use organization-scoped capabilities alongside member roles for club management, seasons, leagues, and club statistics. Define explicit privacy and visibility rules for public scoreboards, spectator links, and QR codes.

## 4. Optional contributions

Consider optional website contributions after tax and legal consultation. Keep contributions independent of account approval, feature access, and mobile billing.

## 5. Subscriptions

Introduce paid plans when they offer recurring value. Keep the existing experience in Free. Plus can add sports and personal analysis. Club can add structured competitions and organization tools. Configure tier contents independently of prices and platform product IDs.

Associate verified StoreKit and Google Play purchases with the Uchiva account so a subscription works across supported platforms, subject to storefront rules. Preserve independent grant sources and reconcile purchases, renewals, failures, grace periods, refunds, and restores from provider state. Prefer official promotional offers. Validate regional storefront requirements before offering web checkout. [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) · [Google Play payments policy](https://support.google.com/googleplay/android-developer/answer/9858738)

Aim for one standard price per tier, billing period, and market across supported sales channels. Compare actual storefront price points and tax treatment before launch. [Apple subscription pricing](https://developer.apple.com/help/app-store-connect/manage-subscriptions/manage-pricing-for-auto-renewable-subscriptions) · [Google Play subscription pricing](https://support.google.com/googleplay/android-developer/answer/140504)

Set a configurable maximum number of active devices for paid features at the Uchiva account level. A phone or a web browser profile can occupy a slot, and a paired watch shares its phone's slot. Let players remove a device themselves and enforce the limit when registering a new one. Free features and account approval retain their existing rules.
