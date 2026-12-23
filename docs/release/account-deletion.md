# Account deletion operations

Uchiva's Android and iPhone account controls link to `/delete-account`. That page opens a browser confirmation backed by `/api/me/deletion` after fresh Firebase ownership verification (Google or Apple). Requests target the verified player ID and Firebase UID, and acceptance immediately revokes all Uchiva application sessions and fences re-registration. Unapproved or profile-less Firebase applicants can also request deletion through the same flow. When a player cannot sign in, use the monitored privacy channel to help them regain access through their Google or Apple identity provider, or verify ownership for owner-assisted deletion via `/api/admin/deletion`. See the [privacy publication instructions](privacy-policy.md) for the public support address.

## Processing and retries

The unified daily Kubernetes `CronJob` (`uchiva-housekeeping`, running `node apps/backend/dist/account-deletion/run-housekeeping.js` with `PGPOOL_MAX=1`) drains pending account deletions alongside expired tombstones, expired/revoked sessions, stale watch readiness rows, and retired avatar objects. PostgreSQL stores the durable deletion job, claim lease, next attempt time, recorded Firebase UID, and unfinished work. Before returning acceptance, Uchiva persists an immutable private deletion receipt at `deletion-receipts/<job-id>.json` in the enrolled Google Cloud Storage bucket (`ASSET_BUCKET`).

A request remains queued until:

- PostgreSQL profile, friendship, roster, invitation, push subscription, approval, session, and associated game records are removed.
- Google Cloud Storage confirms the player's avatar prefix is empty (serialized per player via PostgreSQL advisory lock on the DB lease check, with the GCS HTTP purge executed outside any open database transaction so an in-flight upload cannot recreate a purged object).
- Firebase Authentication confirms the exact recorded Firebase UID is removed (a missing original UID on retry is treated as an idempotent success).

The daily worker runs with a bounded wall-clock budget and handles `SIGTERM` gracefully. Transient storage or Firebase errors retry with backoff, and an expired lease becomes eligible again. Committed competition revisions publish PostgreSQL `NOTIFY` events so live SSE viewers refresh. To run cleanup immediately outside the daily 04:30 UTC schedule, trigger a one-off job from the CronJob:

```sh
kubectl -n uchiva create job --from=cronjob/uchiva-housekeeping manual-housekeeping
```

Inspect CronJob pod logs and sanitized error summaries in Google Cloud Observability to diagnose a backlog. Verify the application pod is healthy, PostgreSQL connectivity is intact, and workload identity credentials can reach GCS (`GOOGLE_APPLICATION_CREDENTIALS`) and Firebase Identity Toolkit (`FIREBASE_ADMIN_CREDENTIALS`). Keep raw player IDs, email addresses, Firebase UIDs, and object keys out of incident notes and logs. After fixing the underlying issue, trigger a manual run or let the next daily schedule resume. Preserve deletion jobs, receipts, and account fences during release rollbacks.

## Restores and provider data

Restore a Cloud SQL PostgreSQL backup into an isolated instance before serving traffic. Apply the current schema, retrieve the retained private deletion receipts from `ASSET_BUCKET` into a protected directory (`0700`, files `0600`), and run the receipt reconciler under the migration role:

```sh
npm run build -w @uchiva/backend
node apps/backend/dist/account-deletion/reconcile-receipts.js /path/to/protected/receipts
```

Keep the restored database isolated until all requeued deletion jobs finish removing restored database records, avatar objects, and Firebase accounts, and verify unrelated games remain intact. If a trustworthy receipt record is missing, keep the restored data private.

| Surface                         | Evidence and operator check                                                                                                                                                                                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cloud SQL PostgreSQL & backups  | Active PostgreSQL records are deleted by the job. Verify automated backup and point-in-time recovery retention, any per-app exports, their access controls and expiry, and reconcile accepted deletions using `reconcile-receipts.js` before opening traffic. |
| GCS avatars & deletion receipts | The job purges the player's avatar prefix in `ASSET_BUCKET` and writes a minimal receipt under `deletion-receipts/`. Verify bucket public-access prevention, soft-delete/lifecycle retention, and receipt expiry covering the backup window.                  |
| Application & ingress logs      | Verify K3s/Traefik and Cloud Logging retention periods and confirm query strings, tokens, and personal identifiers are not logged unnecessarily.                                                                                                              |
| Firebase & push providers       | Uchiva deletes the dedicated `vhonta-uchiva-auth` Firebase user, revokes all application sessions, and removes stored Web Push endpoints. Separate Google/Apple accounts and push providers remain governed by their own privacy policies.                    |

Before publishing updates to the privacy policy, confirm actual Cloud SQL backup retention, GCS object lifecycle/soft-delete retention, log retention, and receipt retention match the public disclosures.
