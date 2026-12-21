import { readFileSync } from "node:fs";
import { Kysely, PostgresDialect } from "kysely";
import { Pool, type PoolConfig, types } from "pg";

type DatabaseRole = "runtime" | "migration";

function required(env: NodeJS.ProcessEnv, name: string) {
  const value = env[name];
  if (!value) throw new Error(`Missing PostgreSQL configuration: ${name}`);
  return value;
}

function safeInteger(value: string) {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) {
    throw new Error("PostgreSQL integer exceeds the supported range");
  }
  return number;
}

export function postgresConfig(
  role: DatabaseRole,
  env = process.env,
): PoolConfig {
  const mode = required(env, "PGSSLMODE");
  if (mode !== "verify-ca" && mode !== "verify-full") {
    throw new Error("PostgreSQL requires verify-ca or verify-full TLS");
  }
  const port = Number(env.PGPORT ?? 5432);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Invalid PostgreSQL port");
  }
  return {
    host: required(env, "PGHOST"),
    port,
    database: required(env, "PGDATABASE"),
    user: required(env, "PGUSER"),
    password: required(env, "PGPASSWORD"),
    ssl: {
      ca: readFileSync(required(env, "PGSSLROOTCERT"), "utf8"),
      rejectUnauthorized: true,
      // Cloud SQL's instance-specific CA is the trust boundary for verify-ca.
      ...(mode === "verify-ca" && { checkServerIdentity: () => undefined }),
    },
    max: role === "runtime" ? 4 : 2,
    application_name: `uchiva-${role}`,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30_000,
    statement_timeout: role === "runtime" ? 10_000 : 300_000,
    idle_in_transaction_session_timeout: 30_000,
    types: {
      getTypeParser(oid, format) {
        return oid === types.builtins.INT8 && format !== "binary"
          ? safeInteger
          : types.getTypeParser(oid, format);
      },
    },
  };
}

export function createPostgresDatabase<Schema>(
  role: DatabaseRole,
  env = process.env,
) {
  const pool = new Pool(postgresConfig(role, env));
  // Idle connection failures are handled by pg; log no credentials or SQL.
  pool.on("error", () =>
    console.error("An idle PostgreSQL connection failed."),
  );
  return new Kysely<Schema>({
    dialect: new PostgresDialect({ pool }),
  });
}
