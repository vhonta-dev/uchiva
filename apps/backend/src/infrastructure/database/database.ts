import {
  HttpException,
  Inject,
  Injectable,
  type OnApplicationShutdown,
  Optional,
  ServiceUnavailableException,
} from "@nestjs/common";
import { type CompiledQuery, type Kysely, sql, type Transaction } from "kysely";
import { apiError } from "../../api-errors.ts";
import { createPostgresDatabase, type DatabaseRole } from "./postgres.ts";
import { queries } from "./schema.ts";

export const DATABASE_ROLE = Symbol("DATABASE_ROLE");

type BatchRows<Queries extends readonly CompiledQuery[]> = {
  [Index in keyof Queries]: Queries[Index] extends CompiledQuery<infer Row>
    ? Row[]
    : never;
};

async function batchRows<const Queries extends readonly CompiledQuery[]>(
  transaction: Transaction<unknown>,
  statements: Queries,
): Promise<BatchRows<Queries>> {
  const rows = [];
  for (const statement of statements) {
    rows.push((await transaction.executeQuery(statement)).rows);
  }
  return rows as BatchRows<Queries>;
}

function logUnexpectedDatabaseError(error: unknown) {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: unknown }).code)
      : undefined;
  const name = error instanceof Error ? error.name : "UnknownError";
  console.error(
    code
      ? `PostgreSQL query failed (${name}, code=${code}).`
      : `PostgreSQL query failed (${name}).`,
  );
}

@Injectable()
export class Database implements OnApplicationShutdown {
  private connection: Kysely<unknown> | undefined;

  constructor(
    @Optional()
    @Inject(DATABASE_ROLE)
    private readonly role: DatabaseRole = "runtime",
  ) {}

  private get db() {
    this.connection ??= createPostgresDatabase<unknown>(this.role);
    return this.connection;
  }

  query<Row>(query: CompiledQuery<Row>): Promise<Row[]> {
    return this.execute(async () => (await this.db.executeQuery(query)).rows);
  }

  batch<const Queries extends readonly CompiledQuery[]>(statements: Queries) {
    return this.execute(() =>
      this.db
        .transaction()
        .setIsolationLevel("repeatable read")
        .setAccessMode("read only")
        .execute((transaction) => batchRows(transaction, statements)),
    );
  }

  // Lock-free single-statement write for row-atomic DAOs.
  mutate<Row>(query: CompiledQuery<Row>): Promise<Row[]> {
    return this.execute(async () => (await this.db.executeQuery(query)).rows);
  }

  // Lock-free multi-statement transaction for independent row/table writes.
  transaction<Result>(
    operation: (transaction: Transaction<unknown>) => Promise<Result>,
  ) {
    return this.execute(() => this.db.transaction().execute(operation));
  }

  transactionBatch<const Queries extends readonly CompiledQuery[]>(
    statements: Queries,
  ) {
    return this.transaction((transaction) =>
      batchRows(transaction, statements),
    );
  }

  // Serialize rare cross-entity identity/deletion writes across pods.
  write<Result>(
    operation: (transaction: Transaction<unknown>) => Promise<Result>,
  ) {
    return this.execute(() =>
      this.db.transaction().execute(async (transaction) => {
        await sql`SELECT pg_advisory_xact_lock(81724001)`.execute(transaction);
        return operation(transaction);
      }),
    );
  }

  writeBatch<const Queries extends readonly CompiledQuery[]>(
    statements: Queries,
  ) {
    return this.write((transaction) => batchRows(transaction, statements));
  }

  // Serialize writes scoped to a single competition without blocking others.
  writeCompetition<Result>(
    competitionId: string,
    operation: (transaction: Transaction<unknown>) => Promise<Result>,
  ) {
    return this.execute(() =>
      this.db.transaction().execute(async (transaction) => {
        await sql`SELECT pg_advisory_xact_lock(81724003, hashtext(${competitionId}))`.execute(
          transaction,
        );
        return operation(transaction);
      }),
    );
  }

  // Acquire sorted per-player locks (81724004) before the competition lock
  // (81724003) to enforce cross-competition single-active-game invariants
  // without deadlock.
  writeCompetitionWithPlayers<Result>(
    competitionId: string,
    playerIds: readonly string[],
    operation: (transaction: Transaction<unknown>) => Promise<Result>,
  ) {
    const sortedPlayers = [...new Set(playerIds)].toSorted();
    return this.execute(() =>
      this.db.transaction().execute(async (transaction) => {
        for (const playerId of sortedPlayers) {
          await sql`SELECT pg_advisory_xact_lock(81724004, hashtext(${playerId}))`.execute(
            transaction,
          );
        }
        await sql`SELECT pg_advisory_xact_lock(81724003, hashtext(${competitionId}))`.execute(
          transaction,
        );
        return operation(transaction);
      }),
    );
  }

  playerStorage<Result>(
    playerId: string,
    operation: (transaction: Transaction<unknown>) => Promise<Result>,
  ) {
    return this.execute(() =>
      this.db.transaction().execute(async (transaction) => {
        await sql`SELECT pg_advisory_xact_lock(81724002, hashtext(${playerId}))`.execute(
          transaction,
        );
        return operation(transaction);
      }),
    );
  }

  async onApplicationShutdown() {
    await this.connection?.destroy();
  }

  private async execute<Result>(
    operation: () => Promise<Result>,
  ): Promise<Result> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof HttpException) throw error;
      logUnexpectedDatabaseError(error);
      throw apiError(
        503,
        "DATABASE_UNAVAILABLE",
        "The database is temporarily unavailable.",
        { messageKey: "database.unavailable" },
      );
    }
  }

  async health(): Promise<{ status: "ok" }> {
    try {
      const [row] = await this.query(
        sql<{ ready: number }>`SELECT 1 AS ready`.compile(queries),
      );
      if (row?.ready === 1) return { status: "ok" };
    } catch {
      // Preserve the health endpoint response for unavailable databases.
    }
    throw new ServiceUnavailableException({ status: "unavailable" });
  }
}
