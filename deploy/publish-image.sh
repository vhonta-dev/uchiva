#!/usr/bin/env bash
# Protected main publication. Follow the shared application registry contract.
set +x
set -euo pipefail
umask 077
exec 3>&1 4>&2
exec >/dev/null 2>&1
work=$(mktemp -d "${RUNNER_TEMP:-/tmp}/uchiva-publish.XXXXXXXX") || { printf 'Publication failed.\n' >&3; exit 1; }
exec >"$work/publish.log" 2>&1
status=failed
digest=''
finish() {
  result=$?
  trap - EXIT
  set +e
  rm -rf -- "$work"
  if [[ "$result" != 0 || "$status" != succeeded ]]; then
    printf 'Uchiva image publication failed.\n' >&3
    exit 1
  fi
  if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
    printf 'digest=%s\n' "$digest" >> "$GITHUB_OUTPUT"
  fi
  printf 'Publication succeeded.\nCross-repository publishing denied.\nSource: %s\nDigest: %s\n' "$GITHUB_SHA" "$digest" >&3
}
trap finish EXIT
: "${GCP_PROJECT_ID:?}" "${GCP_WORKLOAD_IDENTITY_PROVIDER:?}" "${GCP_SERVICE_ACCOUNT:?}"
: "${ACTIONS_ID_TOKEN_REQUEST_URL:?}" "${ACTIONS_ID_TOKEN_REQUEST_TOKEN:?}"
[[ "$GITHUB_REF" == refs/heads/main && "$GITHUB_EVENT_NAME" =~ ^(push|workflow_dispatch)$ && "$GITHUB_SHA" =~ ^[0-9a-f]{40}$ ]]
[[ "$GITHUB_REPOSITORY" == vhonta-dev/uchiva ]]
[[ "$GCP_SERVICE_ACCOUNT" == "uchiva-publisher@$GCP_PROJECT_ID.iam.gserviceaccount.com" ]]
export DOCKER_CONFIG="$work/docker" CLOUDSDK_CONFIG="$work/gcloud"
export CLOUDSDK_CORE_DISABLE_PROMPTS=1 CLOUDSDK_CORE_LOG_HTTP=false
mkdir -p "$DOCKER_CONFIG" "$CLOUDSDK_CONFIG"
audience="//iam.googleapis.com/$GCP_WORKLOAD_IDENTITY_PROVIDER"
encoded_audience=$(jq -rn --arg value "https://iam.googleapis.com/$GCP_WORKLOAD_IDENTITY_PROVIDER" '$value|@uri')
export GOOGLE_APPLICATION_CREDENTIALS="$work/credentials.json"
export CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE="$GOOGLE_APPLICATION_CREDENTIALS"
jq -n --arg audience "$audience" --arg url "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=$encoded_audience" \
  --arg token "$ACTIONS_ID_TOKEN_REQUEST_TOKEN" --arg account "$GCP_SERVICE_ACCOUNT" '{
  type: "external_account", audience: $audience,
  subject_token_type: "urn:ietf:params:oauth:token-type:jwt", token_url: "https://sts.googleapis.com/v1/token",
  service_account_impersonation_url: ("https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/" + $account + ":generateAccessToken"),
  credential_source: {url: $url, headers: {Authorization: ("Bearer " + $token)}, format: {type: "json", subject_token_field_name: "value"}}
}' > "$GOOGLE_APPLICATION_CREDENTIALS"
gcloud auth print-access-token --quiet | docker login -u oauth2accesstoken --password-stdin https://europe-central2-docker.pkg.dev
repository="europe-central2-docker.pkg.dev/$GCP_PROJECT_ID/uchiva/uchiva"
image="$repository:candidate-$GITHUB_SHA"
local_image="uchiva-candidate:$GITHUB_SHA"
[[ $(docker image inspect "$local_image" --format '{{index .Config.Labels "org.opencontainers.image.revision"}}') == "$GITHUB_SHA" ]]
docker tag "$local_image" "$image"
docker push "$image"
digest=$(docker image inspect "$image" --format '{{json .RepoDigests}}' | jq -er --arg repo "$repository" '.[] | select(startswith($repo + "@")) | split("@")[1]')
[[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]]
# A distinct synthetic name makes an unexpected forbidden publication reviewable.
forbidden="europe-central2-docker.pkg.dev/$GCP_PROJECT_ID/gitops-smoke/uchiva-denial:candidate-$GITHUB_SHA"
docker tag "$local_image" "$forbidden"
if docker push "$forbidden" > "$work/denial.log" 2>&1; then
  exit 1
fi
grep -Eiq 'denied|permission|403|unauthorized' "$work/denial.log"
status=succeeded
