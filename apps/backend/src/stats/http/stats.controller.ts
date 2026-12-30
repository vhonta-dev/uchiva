import { Controller, Get, Inject, ParseUUIDPipe, Query } from "@nestjs/common";
import type { PlayerRow } from "../../infrastructure/database/schema.ts";
import { VerifiedPlayer } from "../../sessions/http/application-session.guard.ts";
import { StatsService } from "../stats.service.ts";

@Controller("stats")
export class StatsController {
  constructor(@Inject(StatsService) private readonly stats: StatsService) {}

  @Get("summary")
  summary(@VerifiedPlayer() player: PlayerRow | undefined) {
    return this.stats.summary(player);
  }

  @Get("opponents")
  opponents(@VerifiedPlayer() player: PlayerRow | undefined) {
    return this.stats.opponents(player);
  }

  @Get("head-to-head")
  headToHead(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Query("opponentId", new ParseUUIDPipe({ version: "4" }))
    opponentId: string,
    @Query("timeZone") timeZone: string | undefined,
  ) {
    return this.stats.headToHead(player, opponentId, timeZone);
  }

  @Get("head-to-head/games")
  olderGames(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Query("opponentId", new ParseUUIDPipe({ version: "4" }))
    opponentId: string,
    @Query("before", new ParseUUIDPipe({ version: "4" })) before: string,
  ) {
    return this.stats.olderGames(player, opponentId, before);
  }
}
