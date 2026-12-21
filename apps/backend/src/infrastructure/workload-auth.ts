import { readFileSync } from "node:fs";
import { GoogleAuth, IdentityPoolClient } from "google-auth-library";

// Accept the platform's projected-token configuration only. Construct the
// credential client explicitly so unrelated ADC or executable sources are never used.
export function workloadAuth(
  configPath: string | undefined,
  scope: string,
  impersonation?: { project: string; url: string },
) {
  if (!configPath) throw new Error("Missing workload identity configuration");
  const config = JSON.parse(readFileSync(configPath, "utf8"));
  if (
    config.type !== "external_account" ||
    typeof config.audience !== "string" ||
    !config.audience.startsWith("//iam.googleapis.com/projects/") ||
    config.subject_token_type !== "urn:ietf:params:oauth:token-type:jwt" ||
    config.token_url !== "https://sts.googleapis.com/v1/token" ||
    config.service_account_impersonation_url !== impersonation?.url ||
    config.credential_source?.file !== "/var/run/workload/token"
  )
    throw new Error("Invalid workload identity configuration");
  return new GoogleAuth({
    authClient: new IdentityPoolClient({
      type: "external_account",
      audience: config.audience,
      subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
      token_url: "https://sts.googleapis.com/v1/token",
      ...(impersonation && {
        service_account_impersonation_url: impersonation.url,
      }),
      credential_source: { file: "/var/run/workload/token" },
      scopes: [scope],
    }),
    ...(impersonation && { projectId: impersonation.project }),
  });
}
