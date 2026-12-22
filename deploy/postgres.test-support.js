import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { CompiledQuery, Kysely, PostgresDialect } from "kysely";
import { Client, Pool } from "pg";
import { migrateToLatest } from "../apps/backend/dist/infrastructure/database/migrate.js";
import {
  createPostgresDatabase,
  postgresConfig,
} from "../apps/backend/dist/infrastructure/database/postgres.js";

function command(program, args) {
  return execFileSync(program, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function password() {
  return randomBytes(24).toString("hex");
}

function certificate(directory, name) {
  command("openssl", [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-days",
    "1",
    "-subj",
    `/CN=${name}`,
    "-keyout",
    join(directory, `${name}.key`),
    "-out",
    join(directory, `${name}.pem`),
  ]);
}

// Each run owns a disposable PostgreSQL 17 instance and distinct roles.
export async function postgresFixture(t) {
  const directory = await mkdtemp(join(tmpdir(), "uchiva-postgres-"));
  const cleanup = [];
  let runningContainer;
  t.after(async () => {
    try {
      await Promise.all(cleanup.map((operation) => operation()));
    } finally {
      if (runningContainer)
        command("docker", ["stop", "-t", "1", runningContainer]);
      await rm(directory, { recursive: true, force: true });
    }
  });
  certificate(directory, "ca");
  certificate(directory, "wrong-ca");
  command("openssl", [
    "req",
    "-new",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-subj",
    "/CN=localhost",
    "-keyout",
    join(directory, "server.key"),
    "-out",
    join(directory, "server.csr"),
  ]);
  await writeFile(
    join(directory, "server.ext"),
    "subjectAltName=DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth\n",
  );
  command("openssl", [
    "x509",
    "-req",
    "-in",
    join(directory, "server.csr"),
    "-CA",
    join(directory, "ca.pem"),
    "-CAkey",
    join(directory, "ca.key"),
    "-CAcreateserial",
    "-out",
    join(directory, "server.pem"),
    "-days",
    "1",
    "-extfile",
    join(directory, "server.ext"),
  ]);
  const name = `uchiva-pg-test-${randomUUID()}`;
  const adminPassword = password();
  const migrationPassword = password();
  const runtimePassword = password();
  const image =
    "postgres:17-alpine@sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325";
  command("docker", [
    "run",
    "--rm",
    "-d",
    "--name",
    name,
    "-p",
    "127.0.0.1::5432",
    "-e",
    `POSTGRES_PASSWORD=${adminPassword}`,
    "-e",
    "POSTGRES_DB=uchiva",
    "-v",
    `${directory}:/fixture:ro`,
    image,
    "sh",
    "-ec",
    "install -o postgres -g postgres -m 600 /fixture/server.key /tmp/uchiva-server.key; " +
      "install -o postgres -g postgres -m 644 /fixture/server.pem /tmp/uchiva-server.pem; " +
      "exec docker-entrypoint.sh postgres -c ssl=on -c ssl_key_file=/tmp/uchiva-server.key -c ssl_cert_file=/tmp/uchiva-server.pem",
  ]);
  runningContainer = name;
  const port = Number(
    command("docker", ["port", name, "5432/tcp"]).split(":").at(-1),
  );
  const base = {
    PGHOST: "127.0.0.1",
    PGPORT: String(port),
    PGDATABASE: "uchiva",
    PGSSLMODE: "verify-ca",
    PGSSLROOTCERT: join(directory, "ca.pem"),
  };
  const migration = {
    ...base,
    PGUSER: "uchiva_migration",
    PGPASSWORD: migrationPassword,
  };
  const runtime = {
    ...base,
    PGUSER: "uchiva_runtime",
    PGPASSWORD: runtimePassword,
  };
  const { readFile } = await import("node:fs/promises");
  let admin;
  for (let attempt = 0; attempt < 60; attempt++) {
    const client = new Client({
      host: base.PGHOST,
      port,
      database: base.PGDATABASE,
      user: "postgres",
      password: adminPassword,
      ssl: { ca: await readFile(base.PGSSLROOTCERT, "utf8") },
      connectionTimeoutMillis: 1000,
    });
    try {
      await client.connect();
      admin = client;
      break;
    } catch {
      await client.end().catch(() => undefined);
      await delay(500);
    }
  }
  if (!admin) throw new Error("Isolated PostgreSQL did not become ready");
  try {
    // Match the schema ownership, default grants and connection limits in infra.
    await admin.query(`
      CREATE ROLE uchiva_migration LOGIN CONNECTION LIMIT 2 PASSWORD '${migrationPassword}';
      CREATE ROLE uchiva_runtime LOGIN CONNECTION LIMIT 5 PASSWORD '${runtimePassword}';
      REVOKE ALL ON DATABASE uchiva FROM PUBLIC;
      GRANT CONNECT ON DATABASE uchiva TO uchiva_migration,uchiva_runtime;
      REVOKE ALL ON SCHEMA public FROM PUBLIC;
      ALTER SCHEMA public OWNER TO uchiva_migration;
      GRANT USAGE ON SCHEMA public TO uchiva_runtime;
      ALTER DEFAULT PRIVILEGES FOR ROLE uchiva_migration REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
      ALTER DEFAULT PRIVILEGES FOR ROLE uchiva_migration IN SCHEMA public GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO uchiva_runtime;
      ALTER DEFAULT PRIVILEGES FOR ROLE uchiva_migration IN SCHEMA public GRANT USAGE,SELECT ON SEQUENCES TO uchiva_runtime;
    `);
  } finally {
    await admin.end();
  }
  return {
    runtime,
    migration,
    container: name,
    wrongCa: join(directory, "wrong-ca.pem"),
    onCleanup: (operation) => cleanup.push(operation),
  };
}

// Keep fixture setup/read assertions shared with the historical D1 export tests.
// Only fixture placeholders are converted. Application DAOs use PostgreSQL SQL.
export async function postgresTestDatabase(t) {
  const fixture = await postgresFixture(t);
  const migration = createPostgresDatabase("migration", fixture.migration);
  try {
    await migrateToLatest(migration);
  } finally {
    await migration.destroy();
  }
  const db = new Kysely({
    dialect: new PostgresDialect({
      pool: new Pool({
        ...postgresConfig("migration", fixture.migration),
        max: 1,
      }),
    }),
  });
  fixture.onCleanup(() => db.destroy());
  const before = Object.fromEntries(
    Object.keys(fixture.runtime).map((name) => [name, process.env[name]]),
  );
  Object.assign(process.env, fixture.runtime);
  fixture.onCleanup(() => {
    for (const [name, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  function prepare(sqlText, values = []) {
    let parameter = 0;
    const query = CompiledQuery.raw(
      sqlText.replace(/\?/g, () => `$${++parameter}`),
      values,
    );
    const all = async () => ({ results: (await db.executeQuery(query)).rows });
    return {
      query,
      bind: (...parameters) => prepare(sqlText, parameters),
      all,
      run: all,
      async first(column) {
        const [row] = (await all()).results;
        return (column === undefined ? row : row?.[column]) ?? null;
      },
    };
  }
  return {
    prepare,
    onCleanup: fixture.onCleanup,
    async migration(statement) {
      const owner = createPostgresDatabase("migration", fixture.migration);
      try {
        await owner.executeQuery(CompiledQuery.raw(statement));
      } finally {
        await owner.destroy();
      }
    },
    async batch(statements) {
      return db.transaction().execute(async (transaction) => {
        const results = [];
        for (const statement of statements) {
          results.push({
            results: (await transaction.executeQuery(statement.query)).rows,
          });
        }
        return results;
      });
    },
  };
}
