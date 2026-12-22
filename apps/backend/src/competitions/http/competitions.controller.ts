import type { ServerResponse } from "node:http";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { apiError } from "../../api-errors.ts";
import { PlayersService } from "../../players/players.service.ts";
import { appSessionRequired } from "../../sessions/access-token.ts";
import {
  type ApplicationSessionRequest,
  applicationPrincipal,
  applicationSessionId,
  VerifiedIdentity,
} from "../../sessions/http/application-session.guard.ts";
import { appOrigin } from "../../sessions/http/session-cookies.ts";
import { CompetitionEventsService } from "../competition-events.service.ts";
import { CompetitionsService } from "../competitions.service.ts";

// biome-ignore lint/style/useImportType: Nest needs the DTOs at runtime for validation metadata.
import {
  AwardPoint,
  CorrectGame,
  DismissGame,
  GamePair,
  NewCompetition,
  NewCompetitionGame,
  ScoringVersion,
  StartRematch,
  UpdateScoringMode,
  WatchReadiness,
} from "./competition.dto.ts";

@Controller("competitions")
export class CompetitionsController {
  constructor(
    @Inject(PlayersService) private readonly players: PlayersService,
    @Inject(CompetitionsService)
    private readonly competitions: CompetitionsService,
    @Inject(CompetitionEventsService)
    private readonly events: CompetitionEventsService,
  ) {}

  @Get()
  async list(@VerifiedIdentity() identity: string | undefined) {
    await this.players.require(identity);
    return this.competitions.list();
  }

  @Get("active-games")
  async activeGames(@VerifiedIdentity() identity: string | undefined) {
    const actor = await this.players.require(identity);
    return this.competitions.activeGames(actor.id);
  }

  @Get(":id")
  async detail(
    @VerifiedIdentity() identity: string | undefined,
    @Param("id") id: string,
  ) {
    const actor = await this.players.require(identity);
    return this.competitions.detail(id, actor.id);
  }

  @Get(":id/events")
  async subscribe(
    @Param("id") id: string,
    @Req() request: ApplicationSessionRequest,
    @Res() response: ServerResponse,
  ) {
    const principal = request[applicationPrincipal];
    if (!principal) throw appSessionRequired();
    if (
      (request.headers.origin && request.headers.origin !== appOrigin()) ||
      request.headers["sec-fetch-site"] === "cross-site"
    ) {
      throw apiError(
        403,
        "ORIGIN_MISMATCH",
        "Open live updates from the app origin.",
      );
    }
    const actor = await this.players.require(principal.email);
    await this.competitions.detail(id, actor.id);
    this.events.subscribe(id, response, principal.expiresAt);
  }

  @Post()
  async create(
    @VerifiedIdentity() identity: string | undefined,
    @Body() input: NewCompetition,
  ) {
    const actor = await this.players.require(identity);
    return this.competitions.create(actor.id, input);
  }

  @Get(":id/games/:gameId/history")
  async gameHistory(
    @VerifiedIdentity() identity: string | undefined,
    @Param("id") id: string,
    @Param("gameId") gameId: string,
  ) {
    await this.players.require(identity);
    return this.competitions.gameHistory(id, gameId);
  }

  @Get(":id/games/:gameId/scoreboard")
  async scoreboard(
    @VerifiedIdentity() identity: string | undefined,
    @Param("id") id: string,
    @Param("gameId") gameId: string,
  ) {
    const actor = await this.players.require(identity);
    return this.competitions.scoreboard(actor.id, id, gameId);
  }

  @Post("watch-readiness")
  @HttpCode(200)
  async reportWatchReadiness(
    @Req() request: ApplicationSessionRequest,
    @Body() input: WatchReadiness,
  ) {
    const sessionId = request[applicationSessionId];
    if (!sessionId) throw appSessionRequired();
    return this.competitions.reportWatchReadiness(sessionId, input.ready);
  }

  @Get(":id/watch-readiness")
  async watchReadiness(
    @VerifiedIdentity() identity: string | undefined,
    @Param("id") id: string,
    @Query() input: GamePair,
  ) {
    const actor = await this.players.require(identity);
    return this.competitions.watchReadiness(actor.id, id, input);
  }

  @Post(":id/games")
  async createGame(
    @VerifiedIdentity() identity: string | undefined,
    @Param("id") id: string,
    @Body() input: NewCompetitionGame,
  ) {
    const actor = await this.players.require(identity);
    return (await this.competitions.createGame(actor.id, id, input)).body;
  }

  @Post(":id/games/:gameId/rematch")
  async rematch(
    @VerifiedIdentity() identity: string | undefined,
    @Param("id") id: string,
    @Param("gameId") gameId: string,
    @Body() input: StartRematch,
  ) {
    const actor = await this.players.require(identity);
    return (await this.competitions.rematch(actor.id, id, gameId, input)).body;
  }

  @Post(":id/games/:gameId/points")
  @HttpCode(200)
  async awardPoint(
    @VerifiedIdentity() identity: string | undefined,
    @Param("id") id: string,
    @Param("gameId") gameId: string,
    @Body() input: AwardPoint,
  ) {
    const actor = await this.players.require(identity);
    return (await this.competitions.awardPoint(actor.id, id, gameId, input))
      .body;
  }

  @Post(":id/games/:gameId/scorer")
  @HttpCode(200)
  async takeOverScoring(
    @VerifiedIdentity() identity: string | undefined,
    @Param("id") id: string,
    @Param("gameId") gameId: string,
    @Body() input: ScoringVersion,
  ) {
    const actor = await this.players.require(identity);
    return (
      await this.competitions.takeOverScoring(
        actor.id,
        id,
        gameId,
        input?.modeVersion,
      )
    ).body;
  }

  @Post(":id/games/:gameId/scoring-mode")
  @HttpCode(200)
  async changeScoringMode(
    @VerifiedIdentity() identity: string | undefined,
    @Param("id") id: string,
    @Param("gameId") gameId: string,
    @Body() input: UpdateScoringMode,
  ) {
    const actor = await this.players.require(identity);
    return (
      await this.competitions.changeScoringMode({
        ...input,
        competitionId: id,
        gameId,
        actorId: actor.id,
        actionId: input.actionId.toLowerCase(),
      })
    ).body;
  }

  @Post(":id/games/:gameId/dismiss")
  @HttpCode(200)
  async dismissGame(
    @VerifiedIdentity() identity: string | undefined,
    @Param("id") id: string,
    @Param("gameId") gameId: string,
    @Body() input: DismissGame,
  ) {
    const actor = await this.players.require(identity);
    return (
      await this.competitions.dismissGame(
        actor.id,
        id,
        gameId,
        input.expectedHistoryVersion,
      )
    ).body;
  }

  @Post(":id/games/:gameId/undo")
  @HttpCode(200)
  async undo(
    @VerifiedIdentity() identity: string | undefined,
    @Param("id") id: string,
    @Param("gameId") gameId: string,
    @Body() input: CorrectGame,
  ) {
    const actor = await this.players.require(identity);
    return (
      await this.competitions.correct(actor.id, id, gameId, "undo", input)
    ).body;
  }

  @Post(":id/games/:gameId/redo")
  @HttpCode(200)
  async redo(
    @VerifiedIdentity() identity: string | undefined,
    @Param("id") id: string,
    @Param("gameId") gameId: string,
    @Body() input: CorrectGame,
  ) {
    const actor = await this.players.require(identity);
    return (
      await this.competitions.correct(actor.id, id, gameId, "redo", input)
    ).body;
  }

  @Post(":id/games/:gameId/abandon")
  @HttpCode(200)
  async abandon(
    @VerifiedIdentity() identity: string | undefined,
    @Param("id") id: string,
    @Param("gameId") gameId: string,
  ) {
    const actor = await this.players.require(identity);
    return (await this.competitions.abandon(actor.id, id, gameId)).body;
  }

  @Post(":id/end")
  @HttpCode(200)
  async end(
    @VerifiedIdentity() identity: string | undefined,
    @Param("id") id: string,
  ) {
    const actor = await this.players.require(identity);
    return (await this.competitions.end(actor.id, id)).body;
  }
}
