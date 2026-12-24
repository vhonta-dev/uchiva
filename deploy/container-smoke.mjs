import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { migrateToLatest } from "../apps/backend/dist/infrastructure/database/migrate.js";
import { createPostgresDatabase } from "../apps/backend/dist/infrastructure/database/postgres.js";
import { postgresFixture } from "./postgres.test-support.js";

function docker(args, env = process.env) {
  return execFileSync("docker", args, {
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

test("reviewed production image starts with its restricted runtime and serves health and public pages", async (t) => {
  const image = process.env.UCHIVA_TEST_IMAGE;
  assert.ok(
    image,
    "Set UCHIVA_TEST_IMAGE to the local image built from the reviewed source",
  );
  const fixture = await postgresFixture(t);
  const migration = createPostgresDatabase("migration", fixture.migration);
  try {
    await migrateToLatest(migration);
  } finally {
    await migration.destroy();
  }
  const network = `uchiva-container-test-${randomUUID()}`;
  docker(["network", "create", network]);
  let container;
  try {
    docker([
      "network",
      "connect",
      "--alias",
      "postgres",
      network,
      fixture.container,
    ]);
    const env = {
      ...fixture.runtime,
      PGHOST: "postgres",
      PGPORT: "5432",
      PGSSLROOTCERT: "/etc/postgresql-ca/ca.pem",
    };
    container = docker(
      [
        "run",
        "--rm",
        "-d",
        "--network",
        network,
        "--user",
        "1000:1000",
        "--read-only",
        "--tmpfs",
        "/tmp:size=64m",
        "--cap-drop",
        "ALL",
        "--security-opt",
        "no-new-privileges",
        "-p",
        "127.0.0.1::8080",
        "-v",
        `${fixture.runtime.PGSSLROOTCERT}:/etc/postgresql-ca/ca.pem:ro`,
        ...Object.keys(env).flatMap((name) => ["--env", name]),
        image,
      ],
      { ...process.env, ...env },
    );
    const port = docker(["port", container, "8080/tcp"]).split(":").at(-1);
    const origin = `http://127.0.0.1:${port}`;
    let health;
    for (let attempt = 0; attempt < 30; attempt++) {
      health = await fetch(`${origin}/api/db/health`, {
        signal: AbortSignal.timeout(1000),
      }).catch(() => undefined);
      if (health?.ok) break;
      await delay(500);
    }
    assert.equal(health?.status, 200);
    assert.deepEqual(await health.json(), { status: "ok" });
    assert.equal((await fetch(`${origin}/api/health`)).status, 200);
    for (const path of ["/about", "/privacy", "/delete-account"]) {
      const response = await fetch(`${origin}${path}`);
      assert.equal(response.status, 200);
      assert.match(response.headers.get("content-type"), /text\/html/);
      const legacy = await fetch(`${origin}${path}.html`, {
        redirect: "manual",
      });
      assert.equal(legacy.status, 301);
      assert.equal(legacy.headers.get("location"), path);
    }
    const verification = await fetch(`${origin}/google4308d662cdd6c231.html`);
    assert.equal(verification.status, 200);
    assert.match(verification.headers.get("content-type"), /text\/html/);
    assert.equal(
      await verification.text(),
      "google-site-verification: google4308d662cdd6c231.html",
    );
    assert.equal((await fetch(`${origin}/api/me`)).status, 401);
  } finally {
    if (container) docker(["stop", "-t", "5", container]);
    docker(["network", "disconnect", network, fixture.container]);
    docker(["network", "rm", network]);
  }
});
