import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, stat, writeFile } from "node:fs/promises";
import { Client } from "pg";
import { postgresConfig } from "../apps/backend/dist/infrastructure/database/postgres.js";

// Explicit projection excludes legacy credentials and includes every durable
// field from D1 migration 0019. Column order and row digests are canonical.
export const tables = {
  players: "id email display_name created_at avatar_key",
  competitions:
    "id type organizer_id created_at ended_at name revision first_serve_strategy",
  competition_roster: "competition_id player_id",
  competition_games:
    "id competition_id creator_id first_player_id second_player_id target created_at first_score second_score status winner_id ended_at rematch_of_id created_revision dismissal_revision dismissed_history_version first_server_id serve_revision scoring_mode scoring_mode_version",
  competition_point_actions: "game_id action_id player_id",
  game_commands:
    "game_id command_id kind actor_id request_json target_command_id",
  game_events:
    "game_id sequence event_id command_id occurred_at kind payload_json",
  game_invitations:
    "id game_id recipient_id created_at acknowledged_at invitation_sequence",
  player_friendships:
    "first_player_id second_player_id requester_id accepted_at",
  push_subscriptions:
    "id player_id endpoint p256dh auth created_at last_success_at",
  avatar_cleanup: "object_key eligible_at",
  account_deletions:
    "player_id handoffs available_at lease_id lease_until game_id failures",
  game_scoring_mode_actions: "game_id action_id actor_id expected_version mode",
};
const excluded = [
  "application_sessions",
  "application_session_consumed_tokens",
  "application_session_recoveries",
  "application_registration_grants",
  "watch_readiness",
];
const newTables = [
  "player_approval_decisions",
  "player_identity_recoveries",
  "firebase_deletion_tombstones",
];
const columns = (name) => tables[name].split(" ");
const digest = (rows) =>
  createHash("sha256")
    .update(JSON.stringify(rows.map((row) => JSON.stringify(row)).sort()))
    .digest("hex");
const manifest = (data) =>
  Object.fromEntries(
    Object.keys(tables).map((name) => [
      name,
      { count: data[name].length, sha256: digest(data[name]) },
    ]),
  );
const value = (input) => {
  if (
    input === null ||
    typeof input === "string" ||
    Number.isSafeInteger(input)
  )
    return input;
  throw new Error("Unsupported or unsafe source field value");
};

export async function collectSnapshot(query, preservePush = false) {
  const data = {};
  const excludedCounts = {};
  for (const name of excluded)
    excludedCounts[name] = (
      await query(`SELECT count(*) AS total FROM ${name}`)
    )[0].total;
  for (const name of Object.keys(tables)) {
    const fields = columns(name);
    const selection =
      name === "game_invitations"
        ? fields
            .map((field) =>
              field === "invitation_sequence"
                ? "rowid AS invitation_sequence"
                : field,
            )
            .join(",")
        : fields.join(",");
    const { total } = (await query(`SELECT count(*) AS total FROM ${name}`))[0];
    if (!Number.isSafeInteger(total) || total < 0)
      throw new Error("Invalid source count");
    data[name] = [];
    if (name === "push_subscriptions" && !preservePush) {
      excludedCounts[name] = total;
      continue;
    }
    for (let offset = 0; offset < total; offset += 250) {
      const rows = await query(
        `SELECT ${selection} FROM ${name} ORDER BY ${fields.join(",")} LIMIT 250 OFFSET ${offset}`,
      );
      data[name].push(
        ...rows.map((row) => fields.map((field) => value(row[field]))),
      );
    }
    if (data[name].length !== total)
      throw new Error(`Source count changed for ${name}`);
  }
  // Check again after reading all tables; the source must remain frozen.
  for (const name of Object.keys(tables)) {
    const { total } = (await query(`SELECT count(*) AS total FROM ${name}`))[0];
    if (total !== (excludedCounts[name] ?? data[name].length))
      throw new Error(`Source count changed for ${name}`);
  }
  return {
    version: 1,
    sourceMigration: 19,
    capturedAt: Date.now(),
    preservePush,
    excludedCounts,
    data,
    manifest: manifest(data),
  };
}

function validateSnapshot(snapshot) {
  if (
    snapshot.version !== 1 ||
    snapshot.sourceMigration !== 19 ||
    !Number.isSafeInteger(snapshot.capturedAt) ||
    snapshot.capturedAt <= 0
  )
    throw new Error("Unknown snapshot format");
  const actualManifest = manifest(snapshot.data);
  for (const name of Object.keys(tables)) {
    if (
      !Array.isArray(snapshot.data[name]) ||
      snapshot.data[name].some(
        (row) =>
          !Array.isArray(row) ||
          row.length !== columns(name).length ||
          row.some((field) => {
            value(field);
            return false;
          }),
      )
    )
      throw new Error(`Invalid snapshot table ${name}`);
    const actual = actualManifest[name];
    const expected = snapshot.manifest[name];
    if (actual.count !== expected.count || actual.sha256 !== expected.sha256)
      throw new Error(`Source manifest mismatch for ${name}`);
  }
  if (!snapshot.preservePush && snapshot.data.push_subscriptions.length)
    throw new Error("Unexpected push subscription data");
}

function dependencyOrder(rows, key, parent) {
  const remaining = new Map(rows.map((row) => [key(row), row]));
  if (remaining.size !== rows.length) throw new Error("Duplicate source key");
  const ordered = [];
  while (remaining.size) {
    const before = remaining.size;
    for (const [id, row] of remaining) {
      if (parent(row) && remaining.has(parent(row))) continue;
      ordered.push(row);
      remaining.delete(id);
    }
    if (remaining.size === before) throw new Error("Cyclic source dependency");
  }
  return ordered;
}

export async function importSnapshot(client, snapshot) {
  validateSnapshot(snapshot);
  const data = structuredClone(snapshot.data);
  // Deletion leases are transient. Preserve the durable job and game checkpoint.
  for (const row of data.account_deletions) {
    row[2] = 0;
    row[3] = null;
    row[4] = null;
  }
  const expected = manifest(data);
  data.competition_games = dependencyOrder(
    data.competition_games,
    (row) => row[0],
    (row) => row[12],
  );
  data.game_commands = dependencyOrder(
    data.game_commands,
    (row) => JSON.stringify([row[0], row[1]]),
    (row) => (row[5] === null ? null : JSON.stringify([row[0], row[5]])),
  );
  await client.query("BEGIN");
  try {
    const {
      rows: [owner],
    } = await client.query(
      "SELECT pg_get_userbyid(nspowner)=current_user AS owns FROM pg_namespace WHERE nspname='public'",
    );
    if (!owner?.owns)
      throw new Error("Import requires the schema migration role");
    await client.query("SELECT pg_advisory_xact_lock(81724001)");
    for (const name of [...Object.keys(tables), ...excluded, ...newTables]) {
      const {
        rows: [row],
      } = await client.query(`SELECT count(*) AS total FROM ${name}`);
      if (row.total !== 0)
        throw new Error(`Destination table is not empty: ${name}`);
    }
    for (const name of Object.keys(tables)) {
      // Preserve source revisions and notice acknowledgements; FK and CHECK
      // constraints stay enabled. Trigger state rolls back with this transaction.
      await client.query(`ALTER TABLE ${name} DISABLE TRIGGER USER`);
      const fields = columns(name);
      const extra = name === "account_deletions" ? ["accepted_at"] : [];
      for (let offset = 0; offset < data[name].length; offset += 100) {
        const rows = data[name]
          .slice(offset, offset + 100)
          .map((row) => (extra.length ? [...row, snapshot.capturedAt] : row));
        let parameter = 0;
        await client.query(
          `INSERT INTO ${name} (${[...fields, ...extra].join(",")}) VALUES ${rows.map((row) => `(${row.map(() => `$${++parameter}`).join(",")})`).join(",")}`,
          rows.flat(),
        );
      }
      await client.query(`ALTER TABLE ${name} ENABLE TRIGGER USER`);
    }
    await client.query(
      "SELECT setval(pg_get_serial_sequence('game_invitations','invitation_sequence'),coalesce(max(invitation_sequence),1),count(*)>0) FROM game_invitations",
    );
    const saved = {};
    for (const name of Object.keys(tables)) {
      const fields = columns(name);
      const { rows } = await client.query(
        `SELECT ${fields.join(",")} FROM ${name}`,
      );
      saved[name] = rows.map((row) => fields.map((field) => value(row[field])));
    }
    const actual = manifest(saved);
    for (const name of Object.keys(tables)) {
      if (
        actual[name].count !== expected[name].count ||
        actual[name].sha256 !== expected[name].sha256
      )
        throw new Error(`Destination manifest mismatch for ${name}`);
    }
    await client.query("COMMIT");
    return actual;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

export function assetReferences(snapshot) {
  validateSnapshot(snapshot);
  const deleting = new Set(
    snapshot.data.account_deletions.map((row) => row[0]),
  );
  const required = snapshot.data.players
    .filter((row) => row[4] && !deleting.has(row[0]))
    .map((row) => row[4]);
  const optional = [
    ...snapshot.data.players
      .filter((row) => row[4] && deleting.has(row[0]))
      .map((row) => row[4]),
    ...snapshot.data.avatar_cleanup.map((row) => row[0]),
  ];
  return {
    required: [...new Set(required)].sort(),
    optional: [...new Set(optional)].sort(),
    deleting: [...deleting].sort(),
  };
}

function wranglerQuery(remote) {
  return async (query) => {
    const json = execFileSync(
      "npx",
      [
        "--yes",
        "wrangler@4.171.1",
        "d1",
        "execute",
        "DB",
        remote ? "--remote" : "--local",
        "--json",
        "--command",
        query,
      ],
      {
        encoding: "utf8",
        maxBuffer: 16 * 1024 * 1024,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    const [result] = JSON.parse(json);
    if (!result.success || !Array.isArray(result.results))
      throw new Error("D1 query failed");
    return result.results;
  };
}

async function main() {
  const [command, path, ...options] = process.argv.slice(2);
  if (!path || !["export", "import", "assets"].includes(command))
    throw new Error(
      "Usage: migration-data.mjs export|import|assets /protected/snapshot.json [--remote] [--preserve-push]",
    );
  process.umask(0o077);
  if (command === "export") {
    const query = wranglerQuery(options.includes("--remote"));
    const applied = await query(
      "SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1",
    );
    if (applied[0]?.name !== "0019_active_games.sql")
      throw new Error("Source must be migrated through 0019");
    const snapshot = await collectSnapshot(
      query,
      options.includes("--preserve-push"),
    );
    await writeFile(path, JSON.stringify(snapshot), {
      mode: 0o600,
      flag: "wx",
    });
    console.info(
      JSON.stringify(
        {
          capturedAt: snapshot.capturedAt,
          manifest: snapshot.manifest,
          excludedCounts: snapshot.excludedCounts,
        },
        null,
        2,
      ),
    );
    return;
  }
  if ((await stat(path)).mode & 0o077)
    throw new Error("Snapshot must be access-restricted (0600)");
  const snapshot = JSON.parse(await readFile(path, "utf8"));
  if (command === "assets") {
    await writeFile(
      `${path}.assets.json`,
      JSON.stringify(assetReferences(snapshot)),
      { mode: 0o600, flag: "wx" },
    );
    console.info("Wrote protected asset references.");
    return;
  }
  const client = new Client(postgresConfig("migration"));
  try {
    await client.connect();
    console.info(
      JSON.stringify(await importSnapshot(client, snapshot), null, 2),
    );
  } finally {
    await client.end();
  }
}

if (import.meta.main)
  await main().catch(() => {
    console.error(
      "Migration operation failed. Preserve the snapshot, inspect the protected input and database configuration, and retry against an empty isolated destination.",
    );
    process.exitCode = 1;
  });
