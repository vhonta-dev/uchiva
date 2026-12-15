import type { ServerResponse } from "node:http";
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from "@nestjs/common";
import { identityHeader } from "../../identity.ts";
import { PlayersService } from "../../players/players.service.ts";
import { CompetitionsService } from "../competitions.service.ts";

// biome-ignore lint/style/useImportType: Nest needs the DTOs at runtime for validation metadata.
import {
  AwardPoint,
  CorrectGame,
  DismissGame,
  NewCompetition,
  NewCompetitionGame,
  StartRematch,
} from "./competition.dto.ts";

export function replyWithRevision<T>(
  response: ServerResponse,
  competitionId: string,
  result: { body: T; revision: number | undefined },
) {
  if (result.revision !== undefined) {
    response.setHeader("X-Ping-Pong-Competition-Id", competitionId);
    response.setHeader(
      "X-Ping-Pong-Competition-Revision",
      String(result.revision),
    );
  }
  return result.body;
}

@Controller("competitions")
export class CompetitionsController {
  constructor(
    @Inject(PlayersService) private readonly players: PlayersService,
    @Inject(CompetitionsService)
    private readonly competitions: CompetitionsService,
  ) {}

  @Get()
  async list(@Headers(identityHeader) identity: string | undefined) {
    await this.players.require(identity);
    return this.competitions.list();
  }

  @Get(":id")
  async detail(
    @Headers(identityHeader) identity: string | undefined,
    @Param("id") id: string,
  ) {
    const actor = await this.players.require(identity);
    return this.competitions.detail(id, actor.id);
  }

  @Post()
  async create(
    @Headers(identityHeader) identity: string | undefined,
    @Body() input: NewCompetition,
  ) {
    const actor = await this.players.require(identity);
    return this.competitions.create(actor.id, input);
  }

  @Get(":id/games/:gameId/history")
  async gameHistory(
    @Headers(identityHeader) identity: string | undefined,
    @Param("id") id: string,
    @Param("gameId") gameId: string,
  ) {
    await this.players.require(identity);
    return this.competitions.gameHistory(id, gameId);
  }

  @Get(":id/games/:gameId/scoreboard")
  async scoreboard(
    @Headers(identityHeader) identity: string | undefined,
    @Param("id") id: string,
    @Param("gameId") gameId: string,
    @Query("actionId", new ParseUUIDPipe({ version: "4", optional: true }))
    actionId?: string,
  ) {
    const actor = await this.players.require(identity);
    return this.competitions.scoreboard(actor.id, id, gameId, actionId);
  }

  @Post(":id/games")
  async createGame(
    @Headers(identityHeader) identity: string | undefined,
    @Param("id") id: string,
    @Body() input: NewCompetitionGame,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const actor = await this.players.require(identity);
    return replyWithRevision(
      response,
      id,
      await this.competitions.createGame(actor.id, id, input),
    );
  }

  @Post(":id/games/:gameId/rematch")
  async rematch(
    @Headers(identityHeader) identity: string | undefined,
    @Param("id") id: string,
    @Param("gameId") gameId: string,
    @Body() input: StartRematch,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const actor = await this.players.require(identity);
    return replyWithRevision(
      response,
      id,
      await this.competitions.rematch(actor.id, id, gameId, input),
    );
  }

  @Post(":id/games/:gameId/points")
  @HttpCode(200)
  async awardPoint(
    @Headers(identityHeader) identity: string | undefined,
    @Param("id") id: string,
    @Param("gameId") gameId: string,
    @Body() input: AwardPoint,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const actor = await this.players.require(identity);
    return replyWithRevision(
      response,
      id,
      await this.competitions.awardPoint(actor.id, id, gameId, input),
    );
  }

  @Post(":id/games/:gameId/scorer")
  @HttpCode(200)
  async takeOverScoring(
    @Headers(identityHeader) identity: string | undefined,
    @Param("id") id: string,
    @Param("gameId") gameId: string,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const actor = await this.players.require(identity);
    return replyWithRevision(
      response,
      id,
      await this.competitions.takeOverScoring(actor.id, id, gameId),
    );
  }

  @Post(":id/games/:gameId/dismiss")
  @HttpCode(200)
  async dismissGame(
    @Headers(identityHeader) identity: string | undefined,
    @Param("id") id: string,
    @Param("gameId") gameId: string,
    @Body() input: DismissGame,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const actor = await this.players.require(identity);
    return replyWithRevision(
      response,
      id,
      await this.competitions.dismissGame(
        actor.id,
        id,
        gameId,
        input.expectedHistoryVersion,
      ),
    );
  }

  @Post(":id/games/:gameId/undo")
  @HttpCode(200)
  async undo(
    @Headers(identityHeader) identity: string | undefined,
    @Param("id") id: string,
    @Param("gameId") gameId: string,
    @Body() input: CorrectGame,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const actor = await this.players.require(identity);
    return replyWithRevision(
      response,
      id,
      await this.competitions.correct(actor.id, id, gameId, "undo", input),
    );
  }

  @Post(":id/games/:gameId/redo")
  @HttpCode(200)
  async redo(
    @Headers(identityHeader) identity: string | undefined,
    @Param("id") id: string,
    @Param("gameId") gameId: string,
    @Body() input: CorrectGame,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const actor = await this.players.require(identity);
    return replyWithRevision(
      response,
      id,
      await this.competitions.correct(actor.id, id, gameId, "redo", input),
    );
  }

  @Post(":id/games/:gameId/abandon")
  @HttpCode(200)
  async abandon(
    @Headers(identityHeader) identity: string | undefined,
    @Param("id") id: string,
    @Param("gameId") gameId: string,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const actor = await this.players.require(identity);
    return replyWithRevision(
      response,
      id,
      await this.competitions.abandon(actor.id, id, gameId),
    );
  }

  @Post(":id/end")
  @HttpCode(200)
  async end(
    @Headers(identityHeader) identity: string | undefined,
    @Param("id") id: string,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const actor = await this.players.require(identity);
    return replyWithRevision(
      response,
      id,
      await this.competitions.end(actor.id, id),
    );
  }
}
