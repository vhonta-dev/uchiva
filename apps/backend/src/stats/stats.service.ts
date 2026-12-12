import { Inject, Injectable } from "@nestjs/common";
import { PlayersService } from "../players/players.service.ts";
import {
  effectiveRallies,
  type FinishedGame,
  GAME_PAGE_SIZE,
  gameMetrics,
  gamePage,
} from "./game-metrics.ts";
import { headToHead } from "./head-to-head.ts";
import { type PairHistoryRow, StatsDao } from "./persistence/stats.dao.ts";

@Injectable()
export class StatsService {
  constructor(
    @Inject(PlayersService) private readonly players: PlayersService,
    @Inject(StatsDao) private readonly dao: StatsDao,
  ) {}

  async opponents(identity: string | undefined) {
    const viewer = await this.players.require(identity);
    const rows = await this.dao.opponents(viewer.id);
    return {
      opponents: rows.map(({ id, display_name }) => ({
        id,
        displayName: display_name,
      })),
    };
  }

  async headToHead(
    identity: string | undefined,
    opponentId: string,
    timeZone?: string,
  ) {
    const { id: viewerId } = await this.players.require(identity);
    const opponent = opponentId.toLowerCase();
    const rows = await this.dao.pairHistory(viewerId, opponent);
    const { games, excludedGames } = this.replayPair(rows, viewerId, opponent);
    return { ...headToHead(games, timeZone), excludedGames };
  }

  async olderGames(
    identity: string | undefined,
    opponentId: string,
    before: string,
  ) {
    const { id: viewerId } = await this.players.require(identity);
    const opponent = opponentId.toLowerCase();
    const rows = await this.dao.olderFinishedGames(
      viewerId,
      opponent,
      before.toLowerCase(),
      GAME_PAGE_SIZE + 1,
    );
    const { games } = this.replayPair(rows, viewerId, opponent);
    return gamePage(
      games.map((game, index) => gameMetrics(game, index < GAME_PAGE_SIZE)),
    );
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
