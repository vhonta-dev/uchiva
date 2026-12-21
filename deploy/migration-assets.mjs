import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const avatarKey = /^[a-f0-9-]{36}\/[a-f0-9-]{36}\.webp$/;
const checksum = (bytes) => createHash("sha256").update(bytes).digest("hex");

// The destination adapter must use conditional creation. A resumed copy
// verifies the existing bytes and content type rather than overwriting them.
export async function transferAssets(references, source, destination) {
  const inventory = await source.list();
  const byKey = new Map(inventory.map((object) => [object.key, object]));
  if (byKey.size !== inventory.length)
    throw new Error("Duplicate source object key");
  const required = new Set(references.required);
  const deleting = new Set(references.deleting);
  const selected = new Set([
    ...required,
    ...references.optional,
    ...inventory
      .map(({ key }) => key)
      .filter((key) => deleting.has(key.split("/")[0])),
  ]);
  const copied = [];
  const absent = [];
  for (const key of [...selected].sort()) {
    if (!avatarKey.test(key)) throw new Error("Unexpected avatar reference");
    const listed = byKey.get(key);
    if (!listed) {
      if (required.has(key))
        throw new Error("Required avatar is missing from source inventory");
      absent.push(key);
      continue;
    }
    const object = await source.read(key);
    if (
      object.bytes.length !== listed.size ||
      object.contentType !== "image/webp" ||
      !object.bytes.length ||
      object.bytes.length > 256 * 1024
    )
      throw new Error("Source avatar metadata or size mismatch");
    let saved = await destination.read(key);
    if (!saved) {
      await destination.create(key, object);
      saved = await destination.read(key);
    }
    const sha256 = checksum(object.bytes);
    if (
      !saved ||
      saved.contentType !== object.contentType ||
      saved.bytes.length !== object.bytes.length ||
      checksum(saved.bytes) !== sha256
    )
      throw new Error("Destination avatar verification failed");
    copied.push({
      key,
      size: object.bytes.length,
      contentType: object.contentType,
      sha256,
    });
  }
  return { inventory, copied, absent };
}

function command(program, args) {
  return execFileSync(program, args, {
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 8 * 1024 * 1024,
  });
}

function r2Source(bucket, endpoint, temporary) {
  const aws = (args) =>
    JSON.parse(
      command("aws", [
        "s3api",
        ...args,
        "--endpoint-url",
        endpoint,
        "--output",
        "json",
        "--no-cli-pager",
      ]).toString(),
    );
  return {
    async list() {
      const objects = [];
      let continuation;
      do {
        const page = aws([
          "list-objects-v2",
          "--bucket",
          bucket,
          "--no-paginate",
          ...(continuation ? ["--continuation-token", continuation] : []),
        ]);
        objects.push(
          ...(page.Contents ?? []).map(({ Key, Size }) => ({
            key: Key,
            size: Size,
          })),
        );
        continuation = page.IsTruncated
          ? page.NextContinuationToken
          : undefined;
        if (page.IsTruncated && !continuation)
          throw new Error("Incomplete R2 inventory");
      } while (continuation);
      return objects;
    },
    async read(key) {
      const path = join(temporary, "object.webp");
      const { ContentType } = aws([
        "get-object",
        "--bucket",
        bucket,
        "--key",
        key,
        path,
      ]);
      const bytes = await readFile(path);
      await rm(path);
      return { bytes, contentType: ContentType };
    },
  };
}

function gcsDestination(bucket) {
  const encoded = encodeURIComponent(bucket);
  let token;
  let refreshAt = 0;
  const request = async (url, options = {}) => {
    if (Date.now() >= refreshAt) {
      token = command("gcloud", ["auth", "print-access-token"])
        .toString()
        .trim();
      refreshAt = Date.now() + 10 * 60 * 1000;
    }
    return fetch(url, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${token}`, ...options.headers },
    });
  };
  return {
    async read(key) {
      const response = await request(
        `https://storage.googleapis.com/storage/v1/b/${encoded}/o/${encodeURIComponent(key)}?alt=media`,
      );
      if (response.status === 404) return undefined;
      if (!response.ok) throw new Error("Cannot verify destination object");
      return {
        bytes: Buffer.from(await response.arrayBuffer()),
        contentType: response.headers.get("Content-Type"),
      };
    },
    async create(key, object) {
      const response = await request(
        `https://storage.googleapis.com/upload/storage/v1/b/${encoded}/o?uploadType=media&ifGenerationMatch=0&name=${encodeURIComponent(key)}`,
        {
          method: "POST",
          headers: { "Content-Type": object.contentType },
          body: object.bytes,
        },
      );
      await response.body?.cancel();
      if (!response.ok && response.status !== 412)
        throw new Error("Cannot create destination object");
    },
  };
}

async function main() {
  const [referencesPath, sourceBucket, sourceEndpoint, destinationBucket] =
    process.argv.slice(2);
  if (
    !referencesPath ||
    !sourceBucket ||
    !/^https:\/\/[a-f0-9]+\.r2\.cloudflarestorage\.com$/.test(
      sourceEndpoint ?? "",
    ) ||
    !destinationBucket
  )
    throw new Error(
      "Provide the protected references file, R2 bucket, account S3 HTTPS endpoint, and enrolled GCS bucket",
    );
  if ((await stat(referencesPath)).mode & 0o077)
    throw new Error("References must be access-restricted (0600)");
  process.umask(0o077);
  const references = JSON.parse(await readFile(referencesPath, "utf8"));
  const temporary = await mkdtemp(join(tmpdir(), "uchiva-assets-"));
  try {
    const result = await transferAssets(
      references,
      r2Source(sourceBucket, sourceEndpoint, temporary),
      gcsDestination(destinationBucket),
    );
    await writeFile(`${referencesPath}.manifest.json`, JSON.stringify(result), {
      mode: 0o600,
      flag: "wx",
    });
    console.info(
      `Verified ${result.copied.length} objects; ${result.absent.length} cleanup objects already absent; ${result.inventory.length} inventoried.`,
    );
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

if (import.meta.main)
  await main().catch(() => {
    console.error(
      "Asset transfer failed. Preserve the source inventory and verify protected configuration. Existing copied objects can be verified on retry.",
    );
    process.exitCode = 1;
  });
