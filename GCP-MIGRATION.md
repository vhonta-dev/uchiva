# Uchiva Cloudflare-to-GCP transfer

Use this runbook with the reviewed `migrate-to-gcp` and shared `onboard-uchiva` changes. Work from the repository root with Node 26.13.1. The source remains authoritative until the coordinated maintenance window. Use fictional data and an isolated PostgreSQL destination for rehearsal.

## Rehearse locally

With Docker running, build and run the database and asset transfer tests:

```sh
npm ci
npm run build -w @uchiva/backend
node --test deploy/migration-data.test.js deploy/migration-assets.test.js
```

The database fixture applies all 19 D1 migrations, exports the durable fields and original invitation row order, checks rollback on a bad foreign key, imports twice into an empty PostgreSQL schema, checks row digests and verifies the sequence and session exclusions. The asset fixture exercises interrupted-copy recovery and checksum verification.

## Freeze and export

Agree on the maintenance window and recovery retention with the platform operator. Confirm the shared onboarding, trusted ingress, Firebase providers and owner UID, private database and asset allocation, and verified image and client revisions. Pause the Cloudflare deployment and scheduled deletion processing, block mutations, drain in-flight requests and verify the source is stable before the final export.

Use a protected directory outside the repository. Export with the existing authorized Wrangler account and binding `DB`. The script selects the durable fields directly and excludes session/recovery/registration credentials and watch readiness. Preserve push subscriptions only when the original VAPID pair will be transferred securely. The immutable snapshot includes a count and SHA-256 digest for every durable table and explicit `rowid` order for invitations.

```sh
umask 077
mkdir -m 700 /path/to/protected/uchiva-transfer
node deploy/migration-data.mjs export /path/to/protected/uchiva-transfer/snapshot.json --remote
node deploy/migration-data.mjs assets /path/to/protected/uchiva-transfer/snapshot.json
```

For a local Wrangler D1 fixture, omit `--remote`. For compatible push keys, add `--preserve-push` to export. Review source counts against the snapshot, including intentional exclusions. Keep both the protected snapshot and its reported count/digest manifest. Export again to a new file under the same freeze if validating stable source digests. Source exports do not contain the VAPID private key or application signing keys.

## Import schema and data

Through the authorized private operations path, configure the migration-role `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`, `PGSSLMODE` and `PGSSLROOTCERT` for the empty enrolled destination. Ensure application traffic and background processing remain stopped. Apply migrations, then import:

```sh
npm run migrate -w @uchiva/backend
node deploy/migration-data.mjs import /path/to/protected/uchiva-transfer/snapshot.json
```

The import verifies the source digest, requires an empty schema owned by the migration role, preserves durable IDs and business-row values, validates PostgreSQL foreign keys and checks, resets deletion leases and availability, and reseeds invitations. Existing players are approved, with unlinked Firebase UIDs. It verifies destination counts and digests before commit. The resulting deletion-job manifest reflects the lease reset. A failed import rolls back. Retry from the original protected snapshot against an empty destination. Source data is untouched. Never truncate an active destination to rerun an import.

## Copy private assets

Obtain temporary read-only R2 S3 access and reviewed write/read access to the enrolled asset bucket using the platform operations path. Install AWS CLI and Google Cloud CLI on the operator workstation or operations host. Authenticate `aws` using protected R2 S3 credentials and `gcloud` as the authorized transfer operator. Use the actual bucket names and account-specific R2 HTTPS endpoint from reviewed configuration.

```sh
node deploy/migration-assets.mjs /path/to/protected/uchiva-transfer/snapshot.json.assets.json \
  R2_BUCKET https://ACCOUNT_ID.r2.cloudflarestorage.com GCS_ASSET_BUCKET
```

The tool inventories the source, copies active avatar references, existing queued cleanup keys and objects in pending-deletion prefixes, and checks original keys, byte size, content type and SHA-256. Missing active references fail the transfer. Missing queued cleanup objects are recorded. Existing destination objects must match exactly, so the copy can resume after interruption. The protected manifest is written on success. Review the inventory and manifest, verify bucket public access prevention and scoped privileges, and remove temporary transfer grants after verification. Do not copy unrelated objects or transfer the legacy session signing keys.

## Verify and cut over

Compare destination counts/digests, reference integrity, stored game history and statistics, invitation order, active game and replay behavior. Resume pending deletion work only after asset transfer. Verify that old session credentials are invalid, Google and Apple provider flows restore existing player IDs, new users need owner approval, assets remain private, and scoring, SSE, invitations and both paired watch flows work on the candidate. Verify notification enrollment and synthetic account deletion with actual provider and storage credentials. Check the actual backup and receipt lifecycle and perform isolated recovery with receipt reconciliation as documented in the README.

If integrity or provider checks fail before writes open, keep the destination isolated and recover the frozen Cloudflare source under the agreed rollback procedure. After new writes open, preserve the destination as authoritative and coordinate recovery before reopening either environment. Retain the protected snapshot and source only for the agreed recovery period, then retire the Uchiva-specific Cloudflare deployment, policies and storage through reviewed shared changes.

## Candidate image publication

The protected-main `Publish Uchiva image` workflow in
`.github/workflows/publish-image.yml` uses the `uchiva-publish` GitHub
environment and the enrolled repository-specific Artifact Registry identity.
After the reviewed release source is merged, the maintainer configures the
three environment secrets from the private infra output (`GCP_PROJECT_ID`,
`GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_SERVICE_ACCOUNT`) and restricts deployment
to the main branch. Dispatch the workflow from main. It checks the source,
builds the production image, exercises startup and public/API health against
an isolated PostgreSQL database and publishes the resulting immutable digest.
The workflow reports the source SHA and digest and exercises a denied push to
another repository. Review the digest with the infra operator before enabling
replicas. Use the private migration/import job renderer in the infra runbook
for the enrolled operations namespace.
