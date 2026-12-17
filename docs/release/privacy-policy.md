# Publish the Uchiva privacy policy

The [public privacy policy](../../apps/web/privacy.html) covers the hosted web app, Android phone app and Wear OS companion. The phone links to [the policy](https://uchiva.vhonta.dev/privacy), and its account menu opens [the deletion page](https://uchiva.vhonta.dev/delete-account). Both URLs also appear in the [Google Play listing](store-listing.md).

1. Review the [retention and restore procedures](account-deletion.md#restores-and-provider-data) against the hosted configuration. Confirm the operator named in the policy and resolve any differences between the public copy and actual retention before publishing. Use the [Data Safety worksheet](data-safety.md) for the Play declarations.
2. Set two environment variables for the Vite static asset build. In Cloudflare Workers Builds, set these under the build configuration. For a manual deployment, export them before invoking Wrangler.

   | Build variable                       | Value                                                                                                                           |
   | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
   | `VITE_UCHIVA_PRIVACY_CONTACT`        | `<monitored public support email>`. Use the same mailbox for privacy requests, help with account deletion and the Play listing. |
   | `VITE_UCHIVA_PRIVACY_EFFECTIVE_DATE` | `<YYYY-MM-DD>`. Use the approved effective date of this policy revision.                                                        |

   The build inserts the support link on both pages. It labels the policy Draft until the build has a valid email address and calendar date. Use the real monitored address for the deployment.
3. Follow the [deployment runbook](google-play-release.md#production-and-staging-operator-checks). In a signed-out browser, confirm that both URLs open over HTTPS, the policy displays the effective date, and both support links target the configured mailbox. Follow the deletion link with a fictional account and verify that ownership confirmation and background removal work before inviting testers. [Google Play User Data policy](https://support.google.com/googleplay/android-developer/answer/10144311)
