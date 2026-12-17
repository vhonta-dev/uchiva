import { createHash } from "node:crypto";
import { openAsBlob } from "node:fs";
import { join } from "node:path";

const application = "/androidpublisher/v3/applications/dev.vhonta.uchiva";
const publisher = "https://androidpublisher.googleapis.com";

async function playRequest(token, method, path, body) {
  const headers = { Authorization: `Bearer ${token}` };
  if (body && !(body instanceof Blob)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }
  const response = await fetch(`${publisher}${path}`, {
    method,
    headers,
    body,
    redirect: "error",
    signal: AbortSignal.timeout(600_000),
  });
  const result = await response.json().catch(() => undefined);
  if (!response.ok) {
    throw new Error(
      `${method} ${path} failed (${response.status}): ${result?.error?.message ?? response.statusText}`,
    );
  }
  return result;
}

function prepareTrack(bundle, tracks) {
  const matches = tracks.filter(({ track }) =>
    bundle.allowedTracks.includes(track),
  );
  if (matches.length !== 1) {
    throw new Error(
      `Could not identify the ${bundle.module} Internal Testing track. Check its setup in Play Console.`,
    );
  }
  const { track, releases = [] } = matches[0];
  if (releases.some(({ status }) => status === "draft")) {
    throw new Error(
      `${track} has a draft release. Resolve it in Play Console before publishing.`,
    );
  }
  const versions = releases.flatMap(({ versionCodes }) =>
    versionCodes.map(Number),
  );
  if (versions.some((code) => code > bundle.code)) {
    throw new Error(
      `${track} already has a newer version than ${bundle.code}. Push a fresh release tag to publish this build.`,
    );
  }
  const version = String(bundle.code);
  const alreadyReleased = releases.some(
    ({ status, versionCodes }) =>
      status === "completed" && versionCodes.includes(version),
  );
  return { ...bundle, track, version, alreadyReleased };
}

async function publish(directory, sequence, token) {
  if (
    !directory ||
    !Number.isInteger(sequence) ||
    sequence < 1 ||
    sequence > 1_050_000_000
  ) {
    throw new Error(
      "Supply the verified artifact directory and a valid release sequence.",
    );
  }
  if (!token)
    throw new Error("Set UCHIVA_PLAY_ACCESS_TOKEN before publishing.");
  const targets = [
    {
      module: "mobile",
      code: 2 * sequence - 1,
      allowedTracks: ["qa", "internal"],
    },
    {
      module: "wear",
      code: 2 * sequence,
      allowedTracks: ["wear:qa", "wear:internal"],
    },
  ];
  const bundles = await Promise.all(
    targets.map(async ({ module, ...target }) => ({
      ...target,
      module,
      file: await openAsBlob(
        join(
          directory,
          module,
          "build",
          "outputs",
          "bundle",
          "play",
          `${module}-play.aab`,
        ),
        {
          type: "application/octet-stream",
        },
      ),
    })),
  );

  const { id } = await playRequest(token, "POST", `${application}/edits`, {});
  const edit = `${application}/edits/${encodeURIComponent(id)}`;
  const [{ tracks = [] }, { bundles: uploaded = [] }] = await Promise.all([
    playRequest(token, "GET", `${edit}/tracks`),
    playRequest(token, "GET", `${edit}/bundles`),
  ]);
  const releases = bundles.map((bundle) => prepareTrack(bundle, tracks));
  for (const { track, code, version, file, alreadyReleased } of releases) {
    const existing = uploaded.find(({ versionCode }) => versionCode === code);
    if (existing) {
      const checksum = createHash("sha256");
      for await (const chunk of file.stream()) checksum.update(chunk);
      if (checksum.digest("hex") !== existing.sha256) {
        throw new Error(
          `Play already uses version code ${code} for a different bundle. Retry publishing with the original signed artifact or push a fresh release tag.`,
        );
      }
    } else {
      const { versionCode } = await playRequest(
        token,
        "POST",
        `/upload${edit}/bundles?uploadType=media`,
        file,
      );
      if (versionCode !== code)
        throw new Error(
          `Expected version code ${code}, received ${versionCode}.`,
        );
    }
    if (!alreadyReleased) {
      await playRequest(
        token,
        "PUT",
        `${edit}/tracks/${encodeURIComponent(track)}`,
        {
          track,
          releases: [{ status: "completed", versionCodes: [version] }],
        },
      );
    }
  }
  if (releases.every(({ alreadyReleased }) => alreadyReleased)) {
    console.log("The selected versions are already on Internal Testing.");
    return;
  }

  // Commit both form factors together and preserve any review already in progress.
  await playRequest(
    token,
    "POST",
    `${edit}:commit?changesInReviewBehavior=ERROR_IF_IN_REVIEW`,
  );
  console.log(
    `Submitted to Internal Testing: ${releases.map(({ track, code }) => `${track} (${code})`).join(", ")}`,
  );
}

const [directory, sequence] = process.argv.slice(2);
await publish(
  directory,
  Number(sequence),
  process.env.UCHIVA_PLAY_ACCESS_TOKEN,
).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
