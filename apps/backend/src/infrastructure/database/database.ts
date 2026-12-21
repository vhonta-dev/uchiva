import {
  HttpException,
  Injectable,
  type OnApplicationShutdown,
  ServiceUnavailableException,
} from "@nestjs/common";
import { type CompiledQuery, type Kysely, sql, type Transaction } from "kysely";
import { apiError } from "../../api-errors.ts";
import { createPostgresDatabase } from "./postgres.ts";
import { queries } from "./schema.ts";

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

@Injectable()
export class Database implements OnApplicationShutdown {
  private connection: Kysely<unknown> | undefined;

  private get db() {
    this.connection ??= createPostgresDatabase<unknown>("runtime");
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

  // Serialize short invariant-sensitive writes across all application pods.
  // Acquire the transaction lock before taking any mutable-state snapshot.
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

  mutate<Row>(query: CompiledQuery<Row>): Promise<Row[]> {
    return this.write(
      async (transaction) => (await transaction.executeQuery(query)).rows,
    );
  }

  writeBatch<const Queries extends readonly CompiledQuery[]>(
    statements: Queries,
  ) {
    return this.write((transaction) => batchRows(transaction, statements));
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
      throw apiError(
        503,
        "DATABASE_UNAVAILABLE",
        "The database is temporarily unavailable.",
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
