import type { ServerResponse } from "node:http";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { apiError } from "../../api-errors.ts";
import type { PlayerRow } from "../../infrastructure/database/schema.ts";
import { PlayersService } from "../../players/players.service.ts";
import { appSessionRequired } from "../../sessions/access-token.ts";
import {
  type ApplicationSessionRequest,
  applicationPrincipal,
  applicationSessionId,
  VerifiedPlayer,
} from "../../sessions/http/application-session.guard.ts";
import { appOrigin } from "../../sessions/http/session-cookies.ts";
import { CompetitionEventsService } from "../competition-events.service.ts";
import { CompetitionsService } from "../competitions.service.ts";

// biome-ignore lint/style/useImportType: Nest needs the DTOs at runtime for validation metadata.
import {
  AddCompetitionGuest,
  AwardPoint,
  CorrectGame,
  DismissGame,
  GameMutationView,
  GamePair,
  NewCompetition,
  NewCompetitionGame,
  ScoringVersion,
  StartRematch,
  UpdateScoringMode,
  WatchReadiness,
} from "./competition.dto.ts";

const competitionIdParam = new ParseUUIDPipe({
  version: "4",
  exceptionFactory: () =>
    apiError(404, "COMPETITION_NOT_FOUND", "The competition does not exist."),
});
const gameIdParam = new ParseUUIDPipe({
  version: "4",
  exceptionFactory: () =>
    apiError(
      404,
      "COMPETITION_GAME_NOT_FOUND",
      "The game does not exist in this competition.",
    ),
});

@Controller("competitions")
export class CompetitionsController {
  constructor(
    @Inject(PlayersService) private readonly players: PlayersService,
    @Inject(CompetitionsService)
    private readonly competitions: CompetitionsService,
    @Inject(CompetitionEventsService)
    private readonly events: CompetitionEventsService,
  ) {}

  private async mutationResponse<Value>(
    actorId: string,
    competitionId: string,
    gameId: string,
    body: Value,
    view?: "scoreboard",
  ) {
    if (view === "scoreboard") {
      return this.competitions.scoreboard(actorId, competitionId, gameId);
    }
    return body;
  }

  @Get()
  async list(@VerifiedPlayer() player: PlayerRow | undefined) {
    await this.players.resolvePlayer(player);
    return this.competitions.list();
  }

  @Get("active-games")
  async activeGames(@VerifiedPlayer() player: PlayerRow | undefined) {
    const actor = await this.players.resolvePlayer(player);
    return this.competitions.activeGames(actor.id);
  }

  @Get(":id")
  async detail(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("id", competitionIdParam) id: string,
  ) {
    const actor = await this.players.resolvePlayer(player);
    return this.competitions.detail(id, actor.id);
  }

  @Get(":id/events")
  async subscribe(
    @Param("id", competitionIdParam) id: string,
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
    const revision = await this.competitions.requireRevision(id);
    this.events.subscribe(id, response, principal.expiresAt, revision);
  }

  @Post()
  async create(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Body() input: NewCompetition,
  ) {
    const actor = await this.players.resolvePlayer(player);
    return this.competitions.create(actor.id, input);
  }

  @Post(":id/operators/join")
  @HttpCode(200)
  async joinAsOperator(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("id", competitionIdParam) id: string,
  ) {
    const actor = await this.players.resolvePlayer(player);
    return this.competitions.joinAsOperator(actor.id, id);
  }

  @Delete(":id/operators/me")
  @HttpCode(200)
  async leaveOperator(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("id", competitionIdParam) id: string,
  ) {
    const actor = await this.players.resolvePlayer(player);
    return this.competitions.leaveOperator(actor.id, id);
  }

  @Post(":id/guests")
  async addGuest(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("id", competitionIdParam) id: string,
    @Body() input: AddCompetitionGuest,
  ) {
    const actor = await this.players.resolvePlayer(player);
    return this.competitions.addGuest(actor.id, id, input.name);
  }

  @Get(":id/games/:gameId/history")
  async gameHistory(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("id", competitionIdParam) id: string,
    @Param("gameId", gameIdParam) gameId: string,
  ) {
    await this.players.resolvePlayer(player);
    return this.competitions.gameHistory(id, gameId);
  }

  @Get(":id/games/:gameId/scoreboard")
  async scoreboard(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("id", competitionIdParam) id: string,
    @Param("gameId", gameIdParam) gameId: string,
  ) {
    const actor = await this.players.resolvePlayer(player);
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
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("id", competitionIdParam) id: string,
    @Query() input: GamePair,
  ) {
    const actor = await this.players.resolvePlayer(player);
    return this.competitions.watchReadiness(actor.id, id, input);
  }

  @Post(":id/games")
  async createGame(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("id", competitionIdParam) id: string,
    @Body() input: NewCompetitionGame,
  ) {
    const actor = await this.players.resolvePlayer(player);
    return (await this.competitions.createGame(actor.id, id, input)).body;
  }

  @Post(":id/games/:gameId/rematch")
  async rematch(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("id", competitionIdParam) id: string,
    @Param("gameId", gameIdParam) gameId: string,
    @Body() input: StartRematch,
  ) {
    const actor = await this.players.resolvePlayer(player);
    return (await this.competitions.rematch(actor.id, id, gameId, input)).body;
  }

  @Post(":id/games/:gameId/points")
  @HttpCode(200)
  async awardPoint(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("id", competitionIdParam) id: string,
    @Param("gameId", gameIdParam) gameId: string,
    @Body() input: AwardPoint,
    @Query() query: GameMutationView,
  ) {
    const actor = await this.players.resolvePlayer(player);
    const { body } = await this.competitions.awardPoint(
      actor.id,
      id,
      gameId,
      input,
    );
    return this.mutationResponse(actor.id, id, gameId, body, query.view);
  }

  @Post(":id/games/:gameId/scorer")
  @HttpCode(200)
  async takeOverScoring(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("id", competitionIdParam) id: string,
    @Param("gameId", gameIdParam) gameId: string,
    @Body() input: ScoringVersion,
    @Query() query: GameMutationView,
  ) {
    const actor = await this.players.resolvePlayer(player);
    const { body } = await this.competitions.takeOverScoring(
      actor.id,
      id,
      gameId,
      input?.modeVersion,
    );
    return this.mutationResponse(actor.id, id, gameId, body, query.view);
  }

  @Post(":id/games/:gameId/scoring-mode")
  @HttpCode(200)
  async changeScoringMode(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("id", competitionIdParam) id: string,
    @Param("gameId", gameIdParam) gameId: string,
    @Body() input: UpdateScoringMode,
    @Query() query: GameMutationView,
  ) {
    const actor = await this.players.resolvePlayer(player);
    const { body } = await this.competitions.changeScoringMode({
      ...input,
      competitionId: id,
      gameId,
      actorId: actor.id,
      actionId: input.actionId.toLowerCase(),
    });
    return this.mutationResponse(actor.id, id, gameId, body, query.view);
  }

  @Post(":id/games/:gameId/dismiss")
  @HttpCode(200)
  async dismissGame(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("id", competitionIdParam) id: string,
    @Param("gameId", gameIdParam) gameId: string,
    @Body() input: DismissGame,
    @Query() query: GameMutationView,
  ) {
    const actor = await this.players.resolvePlayer(player);
    const { body } = await this.competitions.dismissGame(
      actor.id,
      id,
      gameId,
      input.expectedHistoryVersion,
    );
    return this.mutationResponse(actor.id, id, gameId, body, query.view);
  }

  @Post(":id/games/:gameId/undo")
  @HttpCode(200)
  async undo(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("id", competitionIdParam) id: string,
    @Param("gameId", gameIdParam) gameId: string,
    @Body() input: CorrectGame,
    @Query() query: GameMutationView,
  ) {
    const actor = await this.players.resolvePlayer(player);
    const { body } = await this.competitions.correct(
      actor.id,
      id,
      gameId,
      "undo",
      input,
    );
    return this.mutationResponse(actor.id, id, gameId, body, query.view);
  }

  @Post(":id/games/:gameId/redo")
  @HttpCode(200)
  async redo(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("id", competitionIdParam) id: string,
    @Param("gameId", gameIdParam) gameId: string,
    @Body() input: CorrectGame,
    @Query() query: GameMutationView,
  ) {
    const actor = await this.players.resolvePlayer(player);
    const { body } = await this.competitions.correct(
      actor.id,
      id,
      gameId,
      "redo",
      input,
    );
    return this.mutationResponse(actor.id, id, gameId, body, query.view);
  }

  @Post(":id/games/:gameId/abandon")
  @HttpCode(200)
  async abandon(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("id", competitionIdParam) id: string,
    @Param("gameId", gameIdParam) gameId: string,
    @Query() query: GameMutationView,
  ) {
    const actor = await this.players.resolvePlayer(player);
    const { body } = await this.competitions.abandon(actor.id, id, gameId);
    return this.mutationResponse(actor.id, id, gameId, body, query.view);
  }

  @Post(":id/end")
  @HttpCode(200)
  async end(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("id", competitionIdParam) id: string,
  ) {
    const actor = await this.players.resolvePlayer(player);
    return (await this.competitions.end(actor.id, id)).body;
  }
}
