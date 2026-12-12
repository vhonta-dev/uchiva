import {
  Controller,
  Get,
  Headers,
  Inject,
  ParseUUIDPipe,
  Query,
} from "@nestjs/common";
import { identityHeader } from "../../identity.ts";
import { StatsService } from "../stats.service.ts";

@Controller("stats")
export class StatsController {
  constructor(@Inject(StatsService) private readonly stats: StatsService) {}

  @Get("opponents")
  opponents(@Headers(identityHeader) identity: string | undefined) {
    return this.stats.opponents(identity);
  }

  @Get("head-to-head")
  headToHead(
    @Headers(identityHeader) identity: string | undefined,
    @Query("opponentId", new ParseUUIDPipe({ version: "4" }))
    opponentId: string,
    @Query("timeZone") timeZone: string | undefined,
  ) {
    return this.stats.headToHead(identity, opponentId, timeZone);
  }

  @Get("head-to-head/games")
  olderGames(
    @Headers(identityHeader) identity: string | undefined,
    @Query("opponentId", new ParseUUIDPipe({ version: "4" }))
    opponentId: string,
    @Query("before", new ParseUUIDPipe({ version: "4" })) before: string,
  ) {
    return this.stats.olderGames(identity, opponentId, before);
  }
}
