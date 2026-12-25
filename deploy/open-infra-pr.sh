#!/usr/bin/env bash
# Open or update the Uchiva image-bump PR in vhonta-dev/infra after publishing an immutable digest.
set +x
set -euo pipefail
umask 077

if [[ -z "${INFRA_PR_TOKEN:-}" ]]; then
  echo "INFRA_PR_TOKEN is not configured in the uchiva-publish environment; skipping automatic vhonta-dev/infra PR."
  exit 0
fi

: "${SOURCE_SHA:?}" "${IMAGE_DIGEST:?}"
[[ "$SOURCE_SHA" =~ ^[0-9a-f]{40}$ ]] || { echo "Invalid SOURCE_SHA: $SOURCE_SHA" >&2; exit 1; }
[[ "$IMAGE_DIGEST" =~ ^sha256:[0-9a-f]{64}$ ]] || { echo "Invalid IMAGE_DIGEST: $IMAGE_DIGEST" >&2; exit 1; }

INFRA_REPO="${INFRA_REPO:-vhonta-dev/infra}"
BRANCH="chore/uchiva-image-update"
SHORT_SHA="${SOURCE_SHA:0:7}"
RUN_URL="${RUN_URL:-https://github.com/vhonta-dev/uchiva/actions}"

work=$(mktemp -d "${RUNNER_TEMP:-/tmp}/uchiva-infra-pr.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT

cat > "$work/askpass.sh" <<'EOF'
#!/usr/bin/env bash
case "$1" in
  *Username*) printf '%s\n' "x-access-token" ;;
  *Password*) printf '%s\n' "$INFRA_PR_TOKEN" ;;
  *) printf '\n' ;;
esac
EOF
chmod 700 "$work/askpass.sh"

export GIT_TERMINAL_PROMPT=0
export GIT_ASKPASS="$work/askpass.sh"
export GH_TOKEN="$INFRA_PR_TOKEN"

git clone --depth=1 "https://github.com/${INFRA_REPO}.git" "$work/infra" >/dev/null 2>&1
cd "$work/infra"

git checkout -B "$BRANCH" origin/main >/dev/null 2>&1

node - "$SOURCE_SHA" "$IMAGE_DIGEST" <<'NODE'
const fs = require("node:fs");
const [sha, digest] = process.argv.slice(2);
const files = [
  "gitops/apps/uchiva/deployment.yaml",
  "gitops/apps/uchiva/housekeeping-cronjob.yaml",
  "gitops/apps/uchiva/push-proxy.yaml",
];
const revRe = /(platform\.vhonta\.dev\/source-revision:\s*")[0-9a-f]{40}(")/g;
const imgRe = /(image:\s*registry\.invalid\/uchiva\/uchiva@)sha256:[0-9a-f]{64}/g;

for (const file of files) {
  const original = fs.readFileSync(file, "utf8");
  let revHits = 0;
  let imgHits = 0;
  const updated = original
    .replace(revRe, (_, pre, post) => {
      revHits += 1;
      return `${pre}${sha}${post}`;
    })
    .replace(imgRe, (_, pre) => {
      imgHits += 1;
      return `${pre}${digest}`;
    });
  if (revHits !== 1 || imgHits !== 1) {
    console.error(`Expected 1 source-revision and 1 image match in ${file}, found rev=${revHits} img=${imgHits}`);
    process.exit(1);
  }
  fs.writeFileSync(file, updated, "utf8");
}
NODE

if git diff --quiet; then
  echo "vhonta-dev/infra main already pins ${SHORT_SHA} (${IMAGE_DIGEST}); no PR needed."
  exit 0
fi

git -c user.name="uchiva-release-bot" \
    -c user.email="uchiva-release-bot@users.noreply.github.com" \
    commit -am "chore(uchiva): update image to ${SHORT_SHA}" >/dev/null

# Skip force-pushing if the rolling branch already has the exact same file contents.
if git ls-remote --exit-code --heads origin "$BRANCH" >/dev/null 2>&1; then
  git fetch --depth=1 origin "$BRANCH" >/dev/null 2>&1
  if git diff --quiet FETCH_HEAD HEAD -- gitops/apps/uchiva/; then
    echo "Rolling branch ${BRANCH} already matches ${SHORT_SHA} (${IMAGE_DIGEST})."
  else
    git push --force origin "HEAD:${BRANCH}" >/dev/null 2>&1
  fi
else
  git push origin "HEAD:${BRANCH}" >/dev/null 2>&1
fi

TITLE="chore(uchiva): update image to ${SHORT_SHA}"
BODY=$(cat <<EOF
## Summary

Updates the pinned Uchiva container image digest and \`platform.vhonta.dev/source-revision\` across all three Uchiva manifests:

- \`gitops/apps/uchiva/deployment.yaml\`
- \`gitops/apps/uchiva/housekeeping-cronjob.yaml\`
- \`gitops/apps/uchiva/push-proxy.yaml\`

| Field | Value |
| --- | --- |
| Source commit | [\`${SHORT_SHA}\`](https://github.com/vhonta-dev/uchiva/commit/${SOURCE_SHA}) (\`${SOURCE_SHA}\`) |
| Image digest | \`${IMAGE_DIGEST}\` |
| Publish run | ${RUN_URL} |

## Evidence

- Built, tested (\`npm run check\`), and smoke-tested (\`deploy/container-smoke.mjs\`) in the linked \`Publish Uchiva image\` workflow run on \`vhonta-dev/uchiva\` \`main\`.

## Merge Danger

**Door:** Two-way (revert this PR to roll back to the previous pinned digest without rebuilding).

**Blast Radius:** Low (updates the Uchiva runtime, housekeeping CronJob, and push proxy image pin in the \`uchiva\` namespace; Argo CD reconciles after merge).
EOF
)

EXISTING_PR=$(gh pr list --repo "$INFRA_REPO" --head "$BRANCH" --base main --state open --json number --jq '.[0].number // empty')
if [[ -n "$EXISTING_PR" ]]; then
  gh pr edit "$EXISTING_PR" --repo "$INFRA_REPO" --title "$TITLE" --body "$BODY" >/dev/null
  echo "Updated existing infra PR: https://github.com/${INFRA_REPO}/pull/${EXISTING_PR}"
else
  PR_URL=$(gh pr create --repo "$INFRA_REPO" --base main --head "$BRANCH" --title "$TITLE" --body "$BODY")
  echo "Created infra PR: ${PR_URL}"
fi
