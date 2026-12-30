import { Inject, Injectable } from "@nestjs/common";
import {
  EntitlementsService,
  HEAD_TO_HEAD,
} from "../entitlements/entitlements.service.ts";
import type { PlayerRow } from "../infrastructure/database/schema.ts";
import { PlayersService } from "../players/players.service.ts";
import {
  effectiveRallies,
  type FinishedGame,
  GAME_PAGE_SIZE,
  type GameMetrics,
  gameMetrics,
  gameMetricsFor,
  gamePage,
  progressionFor,
} from "./game-metrics.ts";
import {
  type GameMetricsRow,
  metricsFromRow,
} from "./game-metrics-persistence.ts";
import { headToHeadFromMetrics } from "./head-to-head.ts";
import {
  type PairHistoryRow,
  type PairSummaryGameRow,
  StatsDao,
} from "./persistence/stats.dao.ts";
import { playerStatsSummary } from "./player-summary.ts";

function hasStoredMetrics(
  row: PairSummaryGameRow,
): row is PairSummaryGameRow & GameMetricsRow {
  return row.game_id !== null;
}

@Injectable()
export class StatsService {
  constructor(
    @Inject(PlayersService) private readonly players: PlayersService,
    @Inject(StatsDao) private readonly dao: StatsDao,
    @Inject(EntitlementsService)
    private readonly entitlements: EntitlementsService,
  ) {}

  async opponents(identity: string | PlayerRow | undefined) {
    const viewerId = await this.requireViewer(identity);
    const rows = await this.dao.opponents(viewerId);
    return {
      opponents: rows.map(({ id, display_name }) => ({
        id,
        displayName: display_name,
      })),
    };
  }

  async summary(identity: string | PlayerRow | undefined) {
    const player = await this.players.resolvePlayer(identity);
    const rows = await this.dao.playerSummary(player.id);
    return playerStatsSummary(
      rows.map(({ id, winner_id, created_at }) => ({
        id,
        winnerId: winner_id,
        createdAt: created_at,
      })),
      player.id,
    );
  }

  async headToHead(
    identity: string | PlayerRow | undefined,
    opponentId: string,
    timeZone?: string,
  ) {
    const viewerId = await this.requireViewer(identity);
    const opponent = opponentId.toLowerCase();
    const { excludedGames, games: rows } = await this.dao.pairSummary(
      viewerId,
      opponent,
    );
    const chronological = rows.toSorted(
      (a, b) =>
        a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
    );
    const pageStart = Math.max(0, chronological.length - GAME_PAGE_SIZE);
    const pageIds = new Set(chronological.slice(pageStart).map((g) => g.id));
    const neededCommandIds = [
      ...new Set(
        chronological
          .filter((row) => pageIds.has(row.id) || !hasStoredMetrics(row))
          .map((row) => row.id),
      ),
    ];
    const commandsByGame = Map.groupBy(
      await this.dao.commandsForGames(neededCommandIds),
      (row) => row.game_id,
    );

    const ordered: GameMetrics[] = chronological.map((row) => {
      if (row.winner_id !== viewerId && row.winner_id !== opponent) {
        throw new Error("Invalid finished game in analytics");
      }
      if (hasStoredMetrics(row)) {
        const progression = pageIds.has(row.id)
          ? progressionFor(
              effectiveRallies(
                commandsByGame.get(row.id) ?? [],
                viewerId,
                opponent,
              ),
            )
          : [];
        return metricsFromRow(row, row, viewerId, progression);
      }
      const commands = commandsByGame.get(row.id) ?? [];
      return gameMetrics(
        {
          id: row.id,
          competitionId: row.competition_id,
          target: row.target,
          createdAt: row.created_at,
          winner: row.winner_id === viewerId ? "v" : "o",
          rallies: effectiveRallies(commands, viewerId, opponent),
        },
        pageIds.has(row.id),
      );
    });
    return { ...headToHeadFromMetrics(ordered, timeZone), excludedGames };
  }

  async olderGames(
    identity: string | PlayerRow | undefined,
    opponentId: string,
    before: string,
  ) {
    const viewerId = await this.requireViewer(identity);
    const opponent = opponentId.toLowerCase();
    const rows = await this.dao.olderFinishedGames(
      viewerId,
      opponent,
      before.toLowerCase(),
      GAME_PAGE_SIZE + 1,
    );
    const { games } = this.replayPair(rows, viewerId, opponent);
    return gamePage(gameMetricsFor(games, 0, GAME_PAGE_SIZE));
  }

  private async requireViewer(identity: string | PlayerRow | undefined) {
    const player = await this.players.resolvePlayer(identity);
    await this.entitlements.requireCapability(player.id, HEAD_TO_HEAD);
    return player.id;
  }

  private replayPair(
    rows: PairHistoryRow[],
    viewerId: string,
    opponent: string,
  ) {
    const groups = Map.groupBy(rows, (row) => row.game_id);
    const games: FinishedGame[] = [];
    let excludedGames = 0;
    for (const [id, history] of groups) {
      const [game] = history;
      if (!game) continue;
      if (game.status !== "finished") {
        excludedGames++;
        continue;
      }
      if (game.winner_id !== viewerId && game.winner_id !== opponent) {
        throw new Error("Invalid finished game in analytics");
      }
      const commands = history.map((row) => {
        if (!row.command_id || !row.kind || !row.occurred_at) {
          throw new Error("Missing effect for a finished game's command");
        }
        return {
          player_id: row.player_id,
          target_command_id: row.target_command_id,
          command_id: row.command_id,
          kind: row.kind,
          occurred_at: row.occurred_at,
        };
      });
      games.push({
        id,
        competitionId: game.competition_id,
        target: game.target,
        createdAt: game.created_at,
        winner: game.winner_id === viewerId ? "v" : "o",
        rallies: effectiveRallies(commands, viewerId, opponent),
      });
    }
    return { games, excludedGames };
  }
}
