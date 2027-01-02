import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { type Kysely, sql, type Transaction } from "kysely";
import { Database } from "../../infrastructure/database/database.ts";
import {
  type PlayerAchievementRow,
  type PlayerAchievementUnlockRow,
  queries,
} from "../../infrastructure/database/schema.ts";
import { computeGameMetricsRow } from "../../stats/game-metrics-persistence.ts";
import type { TimedCommand } from "../../stats/persistence/stats.dao.ts";
import type {
  AchievementSport,
  EvaluatedAchievement,
  EvaluatedGame,
} from "../rules/types.ts";

export type ClaimedAchievementJob = {
  playerId: string;
  sport: string;
  generation: number;
  silentBackfill: boolean;
  attempts: number;
  leaseId: string;
  leaseUntil: number;
};

type EligibleGameQueryRow = {
  id: string;
  competition_id: string;
  first_player_id: string;
  second_player_id: string;
  target: 11 | 21;
  winner_id: string | null;
  created_at: string;
  ended_at: string | null;
  opponent_is_registered: boolean;
  metrics_game_id: string | null;
  first_points: number | null;
  second_points: number | null;
  winner_deficit: number | null;
  deuce: boolean | null;
  first_gp_saved: number | null;
  second_gp_saved: number | null;
  first_longest_run: number | null;
  second_longest_run: number | null;
};

export type EnqueueAchievementOptions = {
  sport?: AchievementSport;
  silentBackfill?: boolean;
  availableAt?: number;
  nowIso?: string;
  ignoreConflict?: boolean;
};

export async function enqueueAchievementRecalculation(
  executor: Kysely<unknown> | Transaction<unknown>,
  playerIds: readonly string[],
  options: EnqueueAchievementOptions = {},
): Promise<number> {
  const uniqueIds = [...new Set(playerIds)];
  if (uniqueIds.length === 0) return 0;

  const sport = options.sport ?? "table_tennis";
  const silentBackfill = options.silentBackfill ?? false;
  const availableAt = options.availableAt ?? Date.now();
  const nowIso = options.nowIso ?? new Date(availableAt).toISOString();

  if (options.ignoreConflict) {
    const { rows } = await sql<{ player_id: string }>`
      INSERT INTO achievement_recalculation_jobs (
        player_id, sport, generation, silent_backfill, available_at, updated_at
      )
      SELECT DISTINCT
        p.id,
        ${sport}::text,
        1::bigint,
        ${silentBackfill}::boolean,
        ${availableAt}::bigint,
        ${nowIso}::text
      FROM unnest(${sql.val(uniqueIds)}::uuid[]) AS input(id)
      JOIN active_players AS p ON p.id = input.id
      ON CONFLICT (player_id, sport) DO NOTHING
      RETURNING player_id
    `.execute(executor);
    return rows.length;
  }

  const { rows } = await sql<{ player_id: string }>`
    INSERT INTO achievement_recalculation_jobs (
      player_id, sport, generation, silent_backfill, available_at, updated_at
    )
    SELECT DISTINCT
      p.id,
      ${sport}::text,
      1::bigint,
      ${silentBackfill}::boolean,
      ${availableAt}::bigint,
      ${nowIso}::text
    FROM unnest(${sql.val(uniqueIds)}::uuid[]) AS input(id)
    JOIN active_players AS p ON p.id = input.id
    ON CONFLICT (player_id, sport) DO UPDATE SET
      generation = achievement_recalculation_jobs.generation + 1,
      silent_backfill = achievement_recalculation_jobs.silent_backfill AND EXCLUDED.silent_backfill,
      available_at = LEAST(achievement_recalculation_jobs.available_at, EXCLUDED.available_at),
      updated_at = EXCLUDED.updated_at
    RETURNING player_id
  `.execute(executor);
  return rows.length;
}

export async function enqueueOpponentsForDeletedPlayer(
  executor: Kysely<unknown> | Transaction<unknown>,
  deletingPlayerId: string,
  options: {
    sport?: AchievementSport;
    availableAt?: number;
    nowIso?: string;
  } = {},
): Promise<number> {
  const sport = options.sport ?? "table_tennis";
  const availableAt = options.availableAt ?? Date.now();
  const nowIso = options.nowIso ?? new Date(availableAt).toISOString();

  await sql`
    DELETE FROM achievement_recalculation_jobs
    WHERE player_id = ${deletingPlayerId}::uuid
  `.execute(executor);

  const { rows: opponents } = await sql<{ id: string }>`
    SELECT DISTINCT opp.id
    FROM (
      SELECT g.second_player_id AS id
      FROM competition_games AS g
      WHERE g.first_player_id = ${deletingPlayerId}::uuid
        AND g.status = 'finished'
      UNION
      SELECT g.first_player_id AS id
      FROM competition_games AS g
      WHERE g.second_player_id = ${deletingPlayerId}::uuid
        AND g.status = 'finished'
      UNION
      SELECT g.first_player_id AS id
      FROM competition_games AS g
      WHERE g.creator_id = ${deletingPlayerId}::uuid
        AND g.status = 'finished'
      UNION
      SELECT g.second_player_id AS id
      FROM competition_games AS g
      WHERE g.creator_id = ${deletingPlayerId}::uuid
        AND g.status = 'finished'
      UNION
      SELECT g.first_player_id AS id
      FROM competition_games AS g
      JOIN game_commands AS c ON c.game_id = g.id
      WHERE c.actor_id = ${deletingPlayerId}::uuid
        AND g.status = 'finished'
      UNION
      SELECT g.second_player_id AS id
      FROM competition_games AS g
      JOIN game_commands AS c ON c.game_id = g.id
      WHERE c.actor_id = ${deletingPlayerId}::uuid
        AND g.status = 'finished'
    ) AS raw_opponents
    JOIN active_players AS opp ON opp.id = raw_opponents.id
    WHERE opp.id <> ${deletingPlayerId}::uuid
  `.execute(executor);

  return enqueueAchievementRecalculation(
    executor,
    opponents.map((row) => row.id),
    { sport, silentBackfill: false, availableAt, nowIso },
  );
}

export function retryBackoffMs(attempts: number): number {
  const safeAttempts = Math.max(0, Math.trunc(attempts));
  return Math.min(5_000 * 2 ** Math.min(safeAttempts, 10), 300_000);
}

@Injectable()
export class AchievementsDao {
  constructor(@Inject(Database) private readonly database: Database) {}

  enqueue(
    playerIds: readonly string[],
    options: EnqueueAchievementOptions = {},
  ): Promise<number> {
    return this.database.transaction((transaction) =>
      enqueueAchievementRecalculation(transaction, playerIds, options),
    );
  }

  async enqueueBackfillForActivePlayers(
    sport: AchievementSport = "table_tennis",
    now = Date.now(),
  ): Promise<number> {
    const nowIso = new Date(now).toISOString();
    const rows = await this.database.mutate(
      sql<{ player_id: string }>`
        WITH players_with_games AS (
          SELECT g.first_player_id AS player_id
          FROM available_competition_games AS g
          WHERE g.status = 'finished'
          UNION
          SELECT g.second_player_id AS player_id
          FROM available_competition_games AS g
          WHERE g.status = 'finished'
        )
        INSERT INTO achievement_recalculation_jobs (
          player_id, sport, generation, silent_backfill, available_at, updated_at
        )
        SELECT DISTINCT p.id, ${sport}::text, 1::bigint, true, ${now}::bigint, ${nowIso}::text
        FROM players_with_games AS g
        JOIN active_players AS p ON p.id = g.player_id
        ON CONFLICT (player_id, sport) DO NOTHING
        RETURNING player_id
      `.compile(queries),
    );
    return rows.length;
  }

  async claimNextJob(
    now = Date.now(),
    leaseMs = 30_000,
  ): Promise<ClaimedAchievementJob | undefined> {
    const leaseId = randomUUID();
    const leaseUntil = now + leaseMs;
    const nowIso = new Date(now).toISOString();
    const [job] = await this.database.mutate(
      sql<ClaimedAchievementJob>`
        UPDATE achievement_recalculation_jobs
        SET lease_id = ${leaseId}::uuid,
            lease_until = ${leaseUntil},
            updated_at = ${nowIso}
        WHERE (player_id, sport) = (
          SELECT player_id, sport
          FROM achievement_recalculation_jobs
          WHERE available_at <= ${now}
            AND (lease_until IS NULL OR lease_until <= ${now})
          ORDER BY available_at ASC, updated_at ASC, player_id ASC, sport ASC
          LIMIT 1
          FOR UPDATE SKIP LOCKED
        )
        RETURNING
          player_id AS "playerId",
          sport,
          generation,
          silent_backfill AS "silentBackfill",
          attempts,
          lease_id AS "leaseId",
          lease_until AS "leaseUntil"
      `.compile(queries),
    );
    return job;
  }

  async eligibleFinishedGames(playerId: string): Promise<EvaluatedGame[]> {
    const rows = await this.database.query(
      sql<EligibleGameQueryRow>`
        SELECT g.id, g.competition_id, g.first_player_id, g.second_player_id,
          g.target, g.winner_id, g.created_at, g.ended_at,
          (opp.player_id IS NOT NULL) AS opponent_is_registered,
          gm.game_id AS metrics_game_id,
          gm.first_points, gm.second_points, gm.winner_deficit, gm.deuce,
          gm.first_gp_saved, gm.second_gp_saved,
          gm.first_longest_run, gm.second_longest_run
        FROM available_competition_games AS g
        JOIN competition_roster AS opp
          ON opp.competition_id = g.competition_id
         AND opp.member_id = CASE
           WHEN g.first_player_id = ${playerId}::uuid THEN g.second_player_id
           ELSE g.first_player_id
         END
        LEFT JOIN game_metrics AS gm ON gm.game_id = g.id
        WHERE (g.first_player_id = ${playerId}::uuid OR g.second_player_id = ${playerId}::uuid)
          AND g.status = 'finished'
        ORDER BY g.created_at ASC, g.id ASC
      `.compile(queries),
    );

    const missingMetricIds = rows
      .filter((row) => row.metrics_game_id === null)
      .map((row) => row.id);

    const commandsByGame = new Map<string, TimedCommand[]>();
    if (missingMetricIds.length > 0) {
      const commandRows = await this.database.query(
        sql<TimedCommand & { game_id: string }>`
          SELECT c.game_id, c.command_id, c.kind, c.target_command_id,
            c.request_json::jsonb ->> 'playerId' AS player_id,
            e.occurred_at
          FROM game_commands AS c
          JOIN game_events AS e
            ON e.game_id = c.game_id
           AND e.command_id = c.command_id
           AND e.kind = CASE c.kind
             WHEN 'award_point' THEN 'point_awarded'
             WHEN 'abandon' THEN 'abandoned'
             WHEN 'undo' THEN 'undone'
             WHEN 'redo' THEN 'redone'
           END
          WHERE c.game_id = ANY(${sql.val(missingMetricIds)}::uuid[])
            AND c.kind IN ('award_point', 'abandon', 'undo', 'redo')
          ORDER BY c.game_id, e.sequence
        `.compile(queries),
      );
      for (const cmd of commandRows) {
        const list = commandsByGame.get(cmd.game_id) ?? [];
        list.push(cmd);
        commandsByGame.set(cmd.game_id, list);
      }
    }

    const evaluated: EvaluatedGame[] = [];
    for (const row of rows) {
      const isFirst = row.first_player_id === playerId;
      let firstPoints = row.first_points;
      let secondPoints = row.second_points;
      let winnerDeficit = row.winner_deficit;
      let deuce = row.deuce;
      let firstGpSaved = row.first_gp_saved;
      let secondGpSaved = row.second_gp_saved;
      let firstLongestRun = row.first_longest_run;
      let secondLongestRun = row.second_longest_run;

      if (row.metrics_game_id === null) {
        const computed = computeGameMetricsRow(
          row,
          commandsByGame.get(row.id) ?? [],
        );
        firstPoints = computed.first_points;
        secondPoints = computed.second_points;
        winnerDeficit = computed.winner_deficit;
        deuce = computed.deuce;
        firstGpSaved = computed.first_gp_saved;
        secondGpSaved = computed.second_gp_saved;
        firstLongestRun = computed.first_longest_run;
        secondLongestRun = computed.second_longest_run;
      }

      evaluated.push({
        gameId: row.id,
        competitionId: row.competition_id,
        target: row.target,
        playerScore: isFirst ? (firstPoints ?? 0) : (secondPoints ?? 0),
        opponentScore: isFirst ? (secondPoints ?? 0) : (firstPoints ?? 0),
        won: row.winner_id === playerId,
        winnerDeficit: winnerDeficit ?? 0,
        deuce: Boolean(deuce),
        gpSaved: isFirst ? (firstGpSaved ?? 0) : (secondGpSaved ?? 0),
        longestRun: isFirst ? (firstLongestRun ?? 0) : (secondLongestRun ?? 0),
        createdAt: row.created_at,
        endedAt: row.ended_at,
        opponentIsRegistered: Boolean(row.opponent_is_registered),
      });
    }
    return evaluated;
  }

  async applyEvaluationAndFinishJob(
    job: ClaimedAchievementJob,
    evaluated: readonly EvaluatedAchievement[],
    now = Date.now(),
  ): Promise<"completed" | "requeued" | "skipped_inactive" | "lease_lost"> {
    const nowIso = new Date(now).toISOString();
    return this.database.playerStorage(job.playerId, async (transaction) => {
      const {
        rows: [claimed],
      } = await sql<{ generation: number }>`
        SELECT generation
        FROM achievement_recalculation_jobs
        WHERE player_id = ${job.playerId}::uuid
          AND sport = ${job.sport}
          AND lease_id = ${job.leaseId}::uuid
      `.execute(transaction);
      if (!claimed) return "lease_lost";

      const {
        rows: [active],
      } = await sql<{ id: string }>`
        SELECT id FROM active_players WHERE id = ${job.playerId}::uuid
      `.execute(transaction);
      if (!active) {
        await sql`
          DELETE FROM achievement_recalculation_jobs
          WHERE player_id = ${job.playerId}::uuid
            AND sport = ${job.sport}
            AND lease_id = ${job.leaseId}::uuid
        `.execute(transaction);
        return "skipped_inactive";
      }

      const acknowledgedAt = job.silentBackfill ? nowIso : null;

      for (const item of evaluated) {
        await sql`
          INSERT INTO player_achievements (
            player_id, sport, achievement_key, progress, current_tier, updated_at
          ) VALUES (
            ${job.playerId}::uuid, ${item.sport}, ${item.key},
            ${item.progress}, ${item.currentTier}, ${nowIso}
          )
          ON CONFLICT (player_id, sport, achievement_key) DO UPDATE SET
            progress = EXCLUDED.progress,
            current_tier = EXCLUDED.current_tier,
            updated_at = EXCLUDED.updated_at
        `.execute(transaction);

        for (const tier of item.qualifiedTiers) {
          await sql`
            INSERT INTO player_achievement_unlocks (
              player_id, sport, achievement_key, tier, unlocked_at, acknowledged_at
            ) VALUES (
              ${job.playerId}::uuid, ${item.sport}, ${item.key},
              ${tier}, ${nowIso}, ${acknowledgedAt}
            )
            ON CONFLICT (player_id, sport, achievement_key, tier) DO NOTHING
          `.execute(transaction);
        }

        if (item.qualifiedTiers.length === 0) {
          await sql`
            DELETE FROM player_achievement_unlocks
            WHERE player_id = ${job.playerId}::uuid
              AND sport = ${item.sport}
              AND achievement_key = ${item.key}
          `.execute(transaction);
        } else {
          await sql`
            DELETE FROM player_achievement_unlocks
            WHERE player_id = ${job.playerId}::uuid
              AND sport = ${item.sport}
              AND achievement_key = ${item.key}
              AND NOT (tier = ANY(${sql.val(item.qualifiedTiers)}::text[]))
          `.execute(transaction);
        }
      }

      const { rows: deleted } = await sql<{ player_id: string }>`
        DELETE FROM achievement_recalculation_jobs
        WHERE player_id = ${job.playerId}::uuid
          AND sport = ${job.sport}
          AND lease_id = ${job.leaseId}::uuid
          AND generation = ${job.generation}
        RETURNING player_id
      `.execute(transaction);

      if (deleted.length > 0) return "completed";

      await sql`
        UPDATE achievement_recalculation_jobs
        SET lease_id = NULL,
            lease_until = NULL,
            available_at = LEAST(available_at, ${now}::bigint),
            attempts = 0,
            updated_at = ${nowIso}::text
        WHERE player_id = ${job.playerId}::uuid
          AND sport = ${job.sport}
          AND lease_id = ${job.leaseId}::uuid
      `.execute(transaction);
      return "requeued";
    });
  }

  async failJob(job: ClaimedAchievementJob, now = Date.now()): Promise<void> {
    const nextAttempts = job.attempts + 1;
    const nextAvailableAt = now + retryBackoffMs(job.attempts);
    const nowIso = new Date(now).toISOString();
    await this.database.mutate(
      sql`
        UPDATE achievement_recalculation_jobs
        SET lease_id = NULL,
            lease_until = NULL,
            attempts = ${nextAttempts},
            available_at = ${nextAvailableAt},
            updated_at = ${nowIso}
        WHERE player_id = ${job.playerId}::uuid
          AND sport = ${job.sport}
          AND lease_id = ${job.leaseId}::uuid
      `.compile(queries),
    );
  }

  async selfAchievements(playerId: string, sport: AchievementSport) {
    const [progressRows, unlockRows] = await this.database.batch([
      sql<PlayerAchievementRow>`
        SELECT player_id, sport, achievement_key, progress, current_tier, updated_at
        FROM player_achievements
        WHERE player_id = ${playerId}::uuid AND sport = ${sport}
      `.compile(queries),
      sql<PlayerAchievementUnlockRow>`
        SELECT id, player_id, sport, achievement_key, tier, unlocked_at, acknowledged_at
        FROM player_achievement_unlocks
        WHERE player_id = ${playerId}::uuid AND sport = ${sport}
        ORDER BY unlocked_at ASC, id ASC
      `.compile(queries),
    ]);
    return { progressRows, unlockRows };
  }

  async friendAchievements(
    viewerId: string,
    targetPlayerId: string,
    sport: AchievementSport,
  ) {
    const [[friend], unlockRows] = await this.database.batch([
      sql<{ id: string; display_name: string }>`
        SELECT target.id, target.display_name
        FROM active_players AS target
        JOIN active_players AS viewer
          ON viewer.id = ${viewerId}::uuid AND viewer.approval_status = 'approved'
        WHERE target.id = ${targetPlayerId}::uuid
          AND target.approval_status = 'approved'
          AND EXISTS (
            SELECT 1 FROM player_friendships AS f
            WHERE f.first_player_id = least(viewer.id, target.id)
              AND f.second_player_id = greatest(viewer.id, target.id)
              AND f.accepted_at IS NOT NULL
          )
      `.compile(queries),
      sql<
        Pick<
          PlayerAchievementUnlockRow,
          "achievement_key" | "tier" | "unlocked_at"
        >
      >`
        SELECT u.achievement_key, u.tier, u.unlocked_at
        FROM player_achievement_unlocks AS u
        WHERE u.player_id = ${targetPlayerId}::uuid
          AND u.sport = ${sport}
          AND EXISTS (
            SELECT 1
            FROM active_players AS target
            JOIN active_players AS viewer
              ON viewer.id = ${viewerId}::uuid AND viewer.approval_status = 'approved'
            WHERE target.id = ${targetPlayerId}::uuid
              AND target.approval_status = 'approved'
              AND EXISTS (
                SELECT 1 FROM player_friendships AS f
                WHERE f.first_player_id = least(viewer.id, target.id)
                  AND f.second_player_id = greatest(viewer.id, target.id)
                  AND f.accepted_at IS NOT NULL
              )
          )
        ORDER BY u.unlocked_at ASC, u.id ASC
      `.compile(queries),
    ]);
    if (!friend) return undefined;
    return {
      player: { id: friend.id, displayName: friend.display_name },
      unlockRows,
    };
  }

  unacknowledgedUnlocks(playerId: string, sport: AchievementSport) {
    return this.database.query(
      sql<
        Pick<
          PlayerAchievementUnlockRow,
          "id" | "sport" | "achievement_key" | "tier" | "unlocked_at"
        >
      >`
        SELECT id, sport, achievement_key, tier, unlocked_at
        FROM player_achievement_unlocks
        WHERE player_id = ${playerId}::uuid
          AND sport = ${sport}
          AND acknowledged_at IS NULL
        ORDER BY unlocked_at ASC, id ASC
      `.compile(queries),
    );
  }

  async acknowledgeUnlock(
    playerId: string,
    unlockId: string,
    nowIso = new Date().toISOString(),
  ): Promise<boolean> {
    const [updated] = await this.database.mutate(
      sql<{ id: string }>`
        UPDATE player_achievement_unlocks
        SET acknowledged_at = COALESCE(acknowledged_at, ${nowIso})
        WHERE id = ${unlockId}::uuid
          AND player_id = ${playerId}::uuid
        RETURNING id
      `.compile(queries),
    );
    return Boolean(updated);
  }
}
