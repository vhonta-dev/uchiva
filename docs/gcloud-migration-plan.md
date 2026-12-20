# Migrate Uchiva to Google Cloud

December 18, 2026

## Goal and scope

Build a shared, affordable Google Cloud platform for projects owned by [vhonta-dev](https://github.com/vhonta-dev), starting with Uchiva. Adopt the K3s, Argo CD and Terraform stack familiar from work. The platform should accommodate a few small projects and Uchiva's expected maximum of about 20 users, with a predictable bill, straightforward recovery, and self-service application sign-in.

A read-only API health probe that reached the existing container took about 6.6 seconds after inactivity, followed by requests of 96–128 ms. The probe returned the expected authorization error. Production D1 SQL execution was fast (3.15 ms at P99), so the migration is primarily a way to eliminate container cold starts, simplify the network and operational model, and share infrastructure across projects.

The first release covers the repository transfer, shared infrastructure, PostgreSQL, application authentication, avatar storage, live scores, and the cutover of the existing production hostname. The user-facing product and its mobile application identities are preserved. Direct watch-to-API networking is a subsequent improvement guided by latency measurements.

## Target infrastructure

```mermaid
flowchart TD
    Git[GitHub vhonta-dev] --> CI[GitHub Actions]
    TF[Terraform infrastructure] --> GCP
    CI --> AR
    CI --> CD[GitOps manifests]
    CD --> Argo
    Watches[Wear OS and Apple Watch] --> Phones[Android and iPhone]
    Phones --> DNS
    Web[Web] --> DNS
    Phones --> Auth
    Web --> Auth
    subgraph GCP[Google Cloud, Frankfurt]
        DNS[Cloud DNS] --> Ingress
        AR[Artifact Registry] --> Uchiva
        subgraph Node[Compute Engine, single K3s node]
            Ingress[Traefik, HTTPS] --> Uchiva[Uchiva web and NestJS]
            Ingress --> Other[Future app namespaces]
            Argo[Argo CD] --> Uchiva
            Argo --> Other
        end
        Uchiva --> PG[(Cloud SQL PostgreSQL, per-app databases)]
        Other --> PG
        Uchiva --> GCS[Private Cloud Storage]
        Auth[Firebase Authentication] -.-> Uchiva
    end
    Other --> Firebase[Project-specific Firebase and AI]
```

- Create one shared, billed GCP platform project in `europe-west3` (Frankfurt). Invite both maintainers with their own identities and label resources by project and environment for cost tracking. The existing Google Play publishing project and the brother's Firebase project can retain their identities and permissions.
- Start with one `e2-medium` VM (2 shared vCPUs, 4 GB RAM), a 30 GiB balanced persistent boot disk, K3s, Argo CD, and Traefik. Reserve a single public IPv4 address for ingress. Issue and renew HTTPS certificates with Let's Encrypt. Keep workloads in separate namespaces, set resource requests and limits, and build container images in CI.
- Use one private-IP Cloud SQL PostgreSQL Enterprise instance, initially `db-f1-micro` (0.6 GiB RAM) with 10 GiB SSD storage. Create a separate database and least-privilege application role for each project, with distinct credentials for migrations. Start with small connection pools and resize the database if resource measurements warrant it. Enable daily backups and seven-day point-in-time recovery, with daily per-app exports retained for 14 days. Shared-core instances are outside the Cloud SQL SLA, and a single-zone outage may interrupt service. Document and rehearse recovery.
- Store application images in regional Artifact Registry, private avatars and backup exports in regional Cloud Storage, credentials in Secret Manager, and Terraform state in a separate versioned GCS bucket. Use Cloud Monitoring and restricted, time-limited application logs.
- Create infrastructure and deployment repositories directly in `vhonta-dev`. Terraform provisions networks, IAM, budgets, compute, SQL, buckets, DNS and registry. Argo CD reconciles application manifests, migrations and ingress from Git. GitHub Actions builds and checks images, then proposes immutable image-digest updates to the deployment repository. Deployments use readiness checks and can return to the last known-compatible image.
- Keep the brother's Firebase project on Spark while its free-tier services suffice. Connecting that project to Cloud Billing can change its Gemini billing model. If he later needs paid GCP services, use the shared platform or a separately budgeted project. Use separate app identity projects and Firebase UIDs. Keep platform access and billing management separate from application identities.

Connect NestJS to PostgreSQL over encrypted private networking in Frankfurt. Each point can be confirmed in one API request, and the API remains running between games. [K3s requirements](https://docs.k3s.io/installation/requirements), [Argo CD](https://argo-cd.readthedocs.io/en/stable/), [Cloud SQL private connections](https://docs.cloud.google.com/sql/docs/postgres/private-ip), [Firebase billing plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans), [Firebase AI pricing](https://firebase.google.com/docs/ai-logic/pricing).

## Cost and value

Estimated monthly USD list prices for a 730-hour month in Frankfurt, before tax, based on the pricing available on December 18, 2026. Costs are for the shared platform, so adding a small project normally consumes spare capacity on the same VM and SQL instance. Confirm the final regional SKUs and billing currency in the [Google Cloud Pricing Calculator](https://cloud.google.com/products/calculator) before provisioning.

| Resource                                              | Initial configuration                                             | Estimated monthly cost |
| ----------------------------------------------------- | ----------------------------------------------------------------- | ---------------------: |
| Compute Engine                                        | `e2-medium`, 4 GB RAM, always on                                  |                    $32 |
| VM storage                                            | 30 GiB balanced persistent disk                                   |                   $3–4 |
| Static IPv4                                           | One in-use external address                                       |                  $3.65 |
| Cloud SQL                                             | `db-f1-micro`, single zone                                        |                  $9.20 |
| Database storage and backups                          | 10 GiB SSD, backup and recovery allowance                         |                   $3–6 |
| DNS                                                   | One managed zone and low query volume, automated TLS certificates |                $0.20–1 |
| Artifact Registry, GCS, Secret Manager and monitoring | Low-volume usage allowance                                        |                   $3–7 |
| Public egress                                         | Allowance for low-volume application traffic                      |                   $2–5 |
| **Expected total**                                    | **Shared starting platform**                                      |             **$56–68** |

Pricing references include [Compute Engine pricing](https://cloud.google.com/products/compute/pricing), [Frankfurt VM estimates](https://vmprices.com/gcp/europe-west3/), [disk pricing](https://cloud.google.com/compute/disks-image-pricing), [IPv4 and network pricing](https://cloud.google.com/vpc/network-pricing), [Cloud SQL pricing](https://cloud.google.com/sql/pricing), [Frankfurt Cloud SQL estimates](https://pickx.kr/en/servers/database?co=gcp&region=frankfurt), [Cloud DNS](https://cloud.google.com/dns/pricing), [Artifact Registry](https://cloud.google.com/artifact-registry/pricing), [Cloud Storage](https://cloud.google.com/storage/pricing), [Secret Manager](https://cloud.google.com/secret-manager/pricing), [Observability](https://cloud.google.com/products/observability/pricing).

- If K3s, Argo CD and the application pods need headroom, resize to `e2-standard-2` (2 vCPUs, 8 GB RAM, about $63/month). The total would become approximately $87–99/month. A brief node restart is acceptable. Validate the resource footprint in staging before choosing the production size.
- If PostgreSQL becomes the bottleneck, `db-g1-small` (1.7 GB RAM) is about $27–31/month for compute, an increase of roughly $18–22. Choose the node or database upgrade based on measurements. Both upgrades together would exceed the $100 target and require a revised estimate.
- Firebase Authentication with Identity Platform offers a no-cost tier for up to 50,000 monthly active users for email and social providers on Blaze. The expected user count fits this tier. Avoid metered SMS sign-in. AI consumption, domain registration, applicable tax, temporary migration overlap, and any paid GitHub organization plan are additional costs. [Firebase Authentication pricing](https://firebase.google.com/docs/auth#usage_limits)
- The additional GCP spend buys the desired platform experience and managed PostgreSQL backup and recovery. One K3s node with a single ingress keeps compute and networking costs predictable. Revisit multi-node hosting and a managed load balancer when availability requirements justify them.

### Budget controls before enabling production

Aim for a shared recurring bill below $100, including tax where applicable. Start with the $56–68 configuration to leave a margin for tax, variable usage and temporary migration overlap. Establish a $100 monthly account-level budget for paid pet projects and a platform-project budget aligned to the selected configuration. Send actual-spend alerts at 50%, 75%, 90% and 100%, plus a forecast alert at 100%, to both maintainers. Review the first week's daily costs and the first full invoice against the estimate, including tax and currency conversion. Rehearse within the shared lean platform using isolated resources. Estimate $10–25 in incremental short-lived resources plus the existing Cloudflare bill during overlap, and retire temporary resources promptly.

Google Cloud alert budgets provide notifications while billing continues. As of the planning date, enforced spend caps cover selected services including Gemini and Cloud Run, with delayed enforcement possible. Compute Engine and Cloud SQL are outside the eligible list. [Budget alerts](https://docs.cloud.google.com/billing/docs/how-to/budgets), [spend-cap eligibility](https://docs.cloud.google.com/billing/docs/how-to/budgets-spend-caps).

- Provision one fixed-size VM and one fixed-size SQL instance through reviewed Terraform changes. Limit compute quotas and permissions to the intended scale where supported. Require explicit review of any size increase, additional region, replica, GPU, load balancer, paid observability feature or other material cost change.
- Enable SQL storage auto-increase with an initial 20 GiB limit and disk usage alerts well before capacity is reached. Review capacity proactively, since storage exhaustion can stop writes. Enable Cloud SQL deletion protection and protect Terraform state and data buckets from accidental destruction. [Cloud SQL storage settings](https://docs.cloud.google.com/sql/docs/postgres/instance-settings)
- Set namespace resource quotas, container limits, API request and upload limits, bounded connection pools, and per-account rate limits. These reduce the impact of traffic spikes or abusive usage on other projects.
- Use Artifact Registry cleanup policies with a retained rollback history, backup and object-lifecycle policies, and 30-day log retention with sensible sampling. Monitor disk usage, backup growth, registry storage, traffic and unusual billing. Use the free observability allocation for routine diagnostics and preserve essential security logs. Review per-image vulnerability scanning cost before enabling automated scanning.
- If paid AI usage is introduced, set a specific service spend cap and application-level request/token limits for that project. Leave the existing Spark project unlinked until paid features are explicitly needed.
- Use budget notifications and anomaly detection for human intervention. Retain the ability to suspend optional workloads quickly and keep the production database available for recovery.

## Repository migration

Uchiva is the pilot repository. Once this plan is merged, transfer it first as a distinct change while Cloudflare production is still running. Create the shared infrastructure and deployment repositories in the organization after the pilot transfer. Inventory the remaining pet-project repositories with their owners and move the agreed repositories in later batches using the same checklist.

1. Confirm `vhonta-dev` is ready to receive repositories, the transferring owners have admin access and permission to create repositories, the destination name is available, and organization-wide access, two-factor authentication, Actions policies and repository rules are appropriate. Check the GitHub plan for required protections on private repositories.
2. Record the current repository identity, open PRs, tags, releases, default branch, branch rules, collaborators, GitHub Apps, webhooks, repository/environment variables and secret names. Coordinate a short release/deployment pause and record the known-good Cloudflare revision. Keep credential values out of the inventory.
3. Transfer `vitaliihonta/uchiva` in place to `vhonta-dev/uchiva` using GitHub's repository transfer feature. Preserve history, issues, pull requests, releases and repository visibility. Keep the old repository name unused to preserve GitHub's redirects. Verify the transferred repository and access for both maintainers. [GitHub transfer documentation](https://docs.github.com/en/repositories/creating-and-managing-repositories/transferring-a-repository)
4. Update Git remotes, README badges, links on the public showcase and release guides, repository URLs in store metadata and external tools, and CI/CD integrations. Reauthorize or reconnect Cloudflare Workers Builds to the organization repository and verify deployment from `main` while the existing infrastructure is active. Update any owner-bound GitHub Apps or OIDC conditions.
5. Verify the existing `android-release` environment, Android signing files and Google Play publisher permissions, Apple signing and TestFlight/App Store Connect integration, release tags, and all CI jobs. Test release workflows without unnecessarily publishing a new store release. Keep signing identities and application IDs stable. Re-enable the existing release/deployment flow when checks pass.
6. Create `vhonta-dev/infrastructure` and `vhonta-dev/deployments` with restricted write access, reviewed infrastructure plans and environment changes, and per-app ownership. For later transfers, check each repository's visibility, secrets, dependency links, package permissions, deployment connections and release history. Preserve separate application access and keep the paid platform project separate from any Spark-only project.

Separate the repository transfer from the hosting cutover so the existing production deployment stays available during development.

## Authentication and security

Replace Cloudflare Access and Managed OAuth with self-service Firebase Authentication. Offer Google and Sign in with Apple across supported clients and a verified recovery/linking flow. NestJS continues to own profiles, competition permissions, scoring authorization and account deletion.

**Application identity and authorization**

- Verify Firebase ID tokens against the configured project using the Firebase Admin SDK in NestJS, then use the existing scoped application sessions. Preserve secure browser cookies, CSRF/origin checks, secure native credential storage, session revocation and watch pairing. Check revocation/disabled status at session establishment and ensure disabling or deleting a user invalidates their app sessions. Keep authentication-provider network calls outside the scoring path. [Firebase token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens), [session management](https://firebase.google.com/docs/auth/admin/manage-sessions)
- Link stable Firebase UIDs to existing player IDs after proving ownership of the registered account. Handle Apple private relay and changed emails through explicit account linking. Preserve profiles and history, prevent duplicate accounts, and require fresh sign-in at cutover. Revoke legacy sessions when Firebase takes over.
- Allow self-service profile creation with existing game authorization checks and abuse controls. Preserve the account-deletion flow across PostgreSQL, avatars and Firebase identities. Keep showcase, privacy and deletion information public and update affected store privacy disclosures. Offer equivalent Apple sign-in to meet iOS requirements. [Apple login and account guidelines](https://developer.apple.com/app-store/review/guidelines/#login-services)

**Platform security**

- Use individual maintainer accounts with MFA and least-privilege IAM. Use GitHub Actions Workload Identity Federation restricted to the repository and deployment environment. Keep the Play publisher identity separate. Give self-managed K3s workloads short-lived per-app credentials using Kubernetes service-account-token federation. Restrict pod access to the VM metadata service. [CI identity federation](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines), [Kubernetes identity federation](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-kubernetes)
- Expose only ingress HTTP/HTTPS publicly. Administer SSH and Argo CD/Kubernetes through restricted IAP/OS Login and port forwarding. Keep SQL private, revoke unnecessary cross-database grants, and assign independent DB roles, namespace RBAC and network policies. Run non-root containers and patch the VM and K3s. [IAP for VM administration](https://docs.cloud.google.com/compute/docs/connect/ssh-using-iap)
- Store secrets in Secret Manager, and keep secret values out of Git, logs and Terraform state. Version and restrict the state and backup buckets, prevent public access to avatars and backups, and keep bounded backup retention. Test recovery of individual apps and the whole database instance.
- Rate-limit registration, auth bootstrap, scoring and uploads. Enforce request size/type constraints and redact credentials and unnecessary user data from logs. Monitor errors, suspicious access, capacity, certificate expiry, backup health and spend. Test unauthorized access before accepting production traffic.

## Application migration and effort

Estimate in focused engineering days for one maintainer, for the initial small deployment. Store review time, account setup, part-time scheduling and the post-cutover observation window are additional calendar time. PostgreSQL and authentication changes require careful integration testing. The REST and paired-device contracts provide a stable boundary for the rest of the migration.

| Phase                    | Deliverable                                                                                                                             |         Effort |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | -------------: |
| 1. Organization transfer | Uchiva moved to `vhonta-dev`, existing CI and Cloudflare deployment verified, remaining projects inventoried                            |      0.5–1 day |
| 2. Shared platform       | Terraform state/project/budgets, fixed VM, K3s/Argo CD, registry, secrets, private Cloud SQL, ingress, monitoring and restore rehearsal |       2–3 days |
| 3. PostgreSQL            | Port Kysely persistence and schema, implement and test the D1-to-PostgreSQL import, validate data and concurrency                       |       4–6 days |
| 4. Authentication        | Firebase onboarding and linking, client login flows, session lifecycle, auth/authorization and deletion verification                    |       4–6 days |
| 5. Runtime and storage   | Run NestJS on K3s with direct PostgreSQL and private GCS, API-owned live updates and scoring instrumentation                            |       2–3 days |
| 6. Staging and release   | Device and browser end-to-end testing, migration/rollback rehearsal, updated signed phone builds, operational and cost checks           |       2–3 days |
| 7. Production cutover    | Final backups/import, hostname cutover, monitored release and handoff                                                                   |      0.5–1 day |
| **Total**                | **Approximately 3–5 focused working weeks**                                                                                             | **15–23 days** |

### Persistence and runtime approach

Use Kysely's PostgreSQL dialect and a direct pooled PostgreSQL connection. Existing SQL relies on SQLite `changes()`, JSON functions, ordered batches and triggers. Port these to PostgreSQL transactions and constraints, accounting for concurrent writes with appropriate locking. Preserve stable point action IDs, idempotency, revisions, authorization, event history and correction semantics. Keep the same API paths and response shapes where possible. Update isolated integration tests to use PostgreSQL and exercise concurrent claims, correction, closure, retry and deletion behavior. The [current architecture](../ARCHITECTURE.md) and [backend guide](../apps/backend/AGENTS.md) describe the existing transaction responsibilities.

Create a target schema and a repeatable import tool that copies a consistent D1 export into PostgreSQL while preserving identifiers, references, timestamps, outcomes, revisions and effective history. Validate row counts, score-versus-history consistency, referential integrity and account/deletion state. Copy R2 avatar objects to private GCS and verify their references and content. Preserve existing push subscriptions and VAPID identity where the origin stays unchanged. Complete or carry over pending account deletion jobs and enforce the target database constraints.

Host the web build and API together on K3s. NestJS owns the authorized live event stream, publishes updates after commit, and provides revision-based snapshot recovery via polling and refresh. Start with one app replica. Adding replicas will require a shared notification mechanism. Keep scoring confirmations lightweight by returning the authoritative saved scoreboard with the mutation, reducing the extra request through the phone. Record timings and action IDs across gesture acceptance, paired-device transport, HTTP, database operations, save acknowledgement and peer refresh. Propose warm scoring API P95 under 300 ms, watch confirmation P95 under 750 ms, and peer score propagation under a second on healthy connectivity. Verify on real devices and use measurements to guide direct watch networking later.

## Cutover and acceptance

1. Rehearse on an isolated staging origin using separate app credentials, database and bucket, fictional player data and the existing signed app identity. Exercise `/api/health`, `/api/db/health`, registration, existing-user linking, account recovery and deletion, scoring and live updates across web, Android/Wear OS and iPhone/Apple Watch, avatar upload, push notifications, restart/reconnect and rejection of unauthenticated or unauthorized requests. Verify the new app releases and old-client upgrade path. Restore a backup into an isolated recovery instance, test per-app exports into a separate database, and verify the imported scores against their histories.
2. Record the final deployed versions, backup/export locations, access controls, forecast spend and migration validation results. Prepare DNS and TLS at the existing `uchiva.vhonta.dev` hostname. Migrate DNS to Cloud DNS after confirming registrar and DNSSEC requirements, preserving existing records including mail and domain verification. Lower TTLs before changing nameservers or records. Validate HTTPS before directing production traffic. Retain DNS on Cloudflare's free plan during the transition if domain registration constraints require it.
3. Coordinate a brief maintenance window with the current players. Pause Cloudflare writes and scheduled mutating jobs, drain or reconcile queued scores, take the final D1 and R2 backups, and import them into the target PostgreSQL/GCS service. Verify counts, effective scores, account mapping, avatar references, health and auth. Confirm the new stack is the sole writer before enabling production at the unchanged hostname. Ensure old clients have an upgrade/sign-in path and new signed builds preserve app and signing identifiers.
4. If verification fails before PostgreSQL starts accepting production writes, revert routing and reopen the original Cloudflare deployment. When PostgreSQL has accepted new writes, keep those writes authoritative. Use a rehearsed reverse migration/reconciliation or repair forward before restoring D1 service. Avoid a split writer or loss of newly recorded games. Retain encrypted, access-restricted source exports during the 14-day recovery window.
5. Observe the GCP deployment for 7–14 days, including real games, session renewal, live scoring on both watches, backups, logs, latency and budget reports. Once acceptance and recovery checks pass, remove obsolete Worker/Container/D1/R2 and Access configurations and cancel the paid Cloudflare subscription after verifying all remaining dependencies. Maintain required domain registration and DNS, and apply the documented backup retention and deletion policies. Review the first full GCP bill before onboarding the next repository's runtime.
