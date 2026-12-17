# Tasks

## 1. NestJS, D1, and Cloudflare Worker

- [ ] 1.1 Remove voice scoring, preview, raw audio parsing, private speech transport, voice-only diagnostics, and the Workers AI binding. Verify that former prepare and save URLs reject requests at both the Worker and NestJS and that no revision, score, or correction is written.
- [ ] 1.2 Remove aliases from profile and scoring contracts. Add a forward-only D1 migration to drop the aliases column. Verify fresh migration and upgrade from populated isolated D1, including preexisting points, corrections, sessions, and profiles. Check the code works before and after the column is dropped.
- [ ] 1.3 Run the backend and isolated gateway suites from the repository root. Verify manual scoring, duplicate action IDs, corrections, rematches, and live revision delivery remain covered. Update the architecture and cutover notes for the retired transport.

## 2. Android phone and Wear OS

- [ ] 2.1 Delete the phone voice listener and relay, alias editing and API fields, and shared voice protocol. Verify a current phone still authenticates, discovers the paired watch, and handles manual point, invitation, and rematch actions.
- [ ] 2.2 Delete Wear capture, permission UI and manifest declarations, voice actions, and app speech output. Verify the watch retains touch input, paired reconciliation, switch-hands vibration and visuals, and TalkBack semantics with reduced motion.
- [ ] 2.3 Build debug phone and Wear APKs and run their unit tests and `lintDebug` tasks. Inspect both merged manifests for the absence of `RECORD_AUDIO`, microphone hardware, and voice listener filters.

## 3. Web and public materials

- [ ] 3.1 Remove browser capture, worklet, voice controls and preview, alias editing, and outdated analytics copy. Verify the manual scoreboard and profile display-name edit and run the web type check and production build.
- [ ] 3.2 Update showcase copy and recapture any affected fictional-player screenshots, including the web scoreboard containing the voice controls. Check `/about` at desktop and phone widths. Verify listing artwork and screenshots reflect the resulting phone and Wear builds.
- [ ] 3.3 Update voice-related privacy policy, Data Safety worksheet, Play listing, release checklist, and diagnostics notes. Reconcile only the superseded voice entries in active OpenSpec changes. Check that the artifacts describe the voice-free build and the privacy policy remains Draft. Coordinate final readiness verification with `add-account-deletion`.

## 4. Cross-platform verification

- [ ] 4.1 Run the full repository checks. Against isolated data, verify paired phone and Wear manual scoring, reconnect and retry, switch-hands cues, web reconciliation, and rematch on the same saved game.
- [ ] 4.2 Build and verify both Play bundles where feasible with the checked-in verifier. Add a verification that neither merged Play manifest declares microphone access or voice-specific components. Record the signer validation level, device coverage, and any blockers in the follow-up PR.

## Workflow follow-up

- Implement from the updated `main` and preserve unrelated changes. Coordinate the follow-up PR with `add-account-deletion`. Keep the listing title **Uchiva - Play. Score. Achieve.** and application ID `dev.vhonta.uchiva`.
- The implementation and verification requested here use local or isolated resources. Future hosted rollout and publishing are separate release steps.
