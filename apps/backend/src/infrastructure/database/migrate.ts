import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type Kysely, sql } from "kysely";
import { FileMigrationProvider, Migrator } from "kysely/migration";
import { createPostgresDatabase } from "./postgres.ts";

export function migrationRunner(db: Kysely<unknown>) {
  return new Migrator({
    db,
    provider: new FileMigrationProvider({
      fs,
      path,
      migrationFolder: fileURLToPath(new URL("./migrations/", import.meta.url)),
    }),
  });
}

export async function migrateToLatest(db: Kysely<unknown>) {
  const { rows } = await sql<{ owns_schema: boolean }>`
    SELECT pg_get_userbyid(nspowner) = current_user AS owns_schema
    FROM pg_namespace WHERE nspname = 'public'
  `.execute(db);
  if (!rows[0]?.owns_schema) {
    throw new Error("The migration role must own the public schema");
  }
  const result = await migrationRunner(db).migrateToLatest();
  if (result.error) throw result.error;
  return result.results ?? [];
}

if (import.meta.main) {
  const db = createPostgresDatabase<unknown>("migration");
  try {
    for (const result of await migrateToLatest(db)) {
      console.log(`${result.migrationName}: ${result.status}`);
    }
  } catch {
    console.error(
      "PostgreSQL migration failed. Verify schema and role configuration.",
    );
    process.exitCode = 1;
  } finally {
    await db.destroy();
  }
}
