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
import { isUchivaOwner } from "../../players/uchiva-owner.ts";
import { appSessionRequired } from "../../sessions/access-token.ts";
import { ApplicationSessionsService } from "../../sessions/application-sessions.service.ts";
import {
  type ApplicationSessionRequest,
  applicationPrincipal,
  applicationSessionId,
  bearerToken,
} from "../../sessions/http/application-session.guard.ts";
import {
  accessCredential,
  appOrigin,
} from "../../sessions/http/session-cookies.ts";
import { CompetitionEventsService } from "../competition-events.service.ts";
import { CompetitionsService } from "../competitions.service.ts";
import type { CompetitionViewer } from "../persistence/competition-visibility.queries.ts";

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

function competitionViewer(
  request: ApplicationSessionRequest,
): CompetitionViewer {
  const principal = request[applicationPrincipal];
  if (!principal) throw appSessionRequired();
  return { playerId: principal.playerId, isOwner: isUchivaOwner(principal) };
}

@Controller("competitions")
export class CompetitionsController {
  constructor(
    @Inject(CompetitionsService)
    private readonly competitions: CompetitionsService,
    @Inject(CompetitionEventsService)
    private readonly events: CompetitionEventsService,
    @Inject(ApplicationSessionsService)
    private readonly sessions: ApplicationSessionsService,
  ) {}

  private async mutationResponse<Value extends { rematchOfId?: string | null }>(
    viewer: CompetitionViewer,
    competitionId: string,
    gameId: string,
    body: Value,
    view?: "scoreboard",
  ) {
    if (view === "scoreboard") {
      return this.competitions.scoreboard(viewer, competitionId, gameId);
    }
    return this.competitions.visibleMutationResult(
      competitionId,
      gameId,
      viewer,
      body,
    );
  }

  @Get()
  async list(@Req() request: ApplicationSessionRequest) {
    return this.competitions.list(competitionViewer(request));
  }

  @Get("active-games")
  async activeGames(@Req() request: ApplicationSessionRequest) {
    const viewer = competitionViewer(request);
    return this.competitions.activeGames(viewer.playerId);
  }

  @Get("watch-setup")
  async watchSetup(@Req() request: ApplicationSessionRequest) {
    const viewer = competitionViewer(request);
    return this.competitions.watchSetup(viewer.playerId);
  }

  @Get("roster-suggestions")
  async rosterSuggestions(@Req() request: ApplicationSessionRequest) {
    return this.competitions.rosterSuggestions(
      competitionViewer(request).playerId,
    );
  }

  @Get(":id")
  async detail(
    @Req() request: ApplicationSessionRequest,
    @Param("id", competitionIdParam) id: string,
  ) {
    const viewer = competitionViewer(request);
    return this.competitions.detail(id, viewer);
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
        { messageKey: "origin.live_updates" },
      );
    }
    const viewer = competitionViewer(request);
    const projection = await this.competitions.liveProjection(id, viewer);
    const token =
      request.headers.authorization !== undefined
        ? bearerToken(request.headers.authorization)
        : accessCredential(request);
    this.events.subscribe(id, response, principal.expiresAt, {
      sessionId: principal.id,
      projection,
      read: async () => {
        const session = await this.sessions.authorize(token);
        return this.competitions.liveProjection(id, {
          playerId: session.playerId,
          isOwner: isUchivaOwner(session),
        });
      },
    });
  }

  @Post()
  async create(
    @Req() request: ApplicationSessionRequest,
    @Body() input: NewCompetition,
  ) {
    const viewer = competitionViewer(request);
    return this.competitions.create(viewer, input);
  }

  @Post(":id/operators/join")
  @HttpCode(200)
  async joinAsOperator(
    @Req() request: ApplicationSessionRequest,
    @Param("id", competitionIdParam) id: string,
  ) {
    const viewer = competitionViewer(request);
    return this.competitions.joinAsOperator(viewer, id);
  }

  @Delete(":id/operators/me")
  @HttpCode(200)
  async leaveOperator(
    @Req() request: ApplicationSessionRequest,
    @Param("id", competitionIdParam) id: string,
  ) {
    const viewer = competitionViewer(request);
    return this.competitions.leaveOperator(viewer, id);
  }

  @Post(":id/guests")
  async addGuest(
    @Req() request: ApplicationSessionRequest,
    @Param("id", competitionIdParam) id: string,
    @Body() input: AddCompetitionGuest,
  ) {
    const viewer = competitionViewer(request);
    return this.competitions.addGuest(viewer, id, input.name);
  }

  @Get(":id/games/:gameId/history")
  async gameHistory(
    @Req() request: ApplicationSessionRequest,
    @Param("id", competitionIdParam) id: string,
    @Param("gameId", gameIdParam) gameId: string,
  ) {
    return this.competitions.gameHistory(
      id,
      gameId,
      competitionViewer(request),
    );
  }

  @Get(":id/games/:gameId/scoreboard")
  async scoreboard(
    @Req() request: ApplicationSessionRequest,
    @Param("id", competitionIdParam) id: string,
    @Param("gameId", gameIdParam) gameId: string,
  ) {
    const viewer = competitionViewer(request);
    return this.competitions.scoreboard(viewer, id, gameId);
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
    @Req() request: ApplicationSessionRequest,
    @Param("id", competitionIdParam) id: string,
    @Query() input: GamePair,
  ) {
    const viewer = competitionViewer(request);
    return this.competitions.watchReadiness(viewer, id, input);
  }

  @Post(":id/games")
  async createGame(
    @Req() request: ApplicationSessionRequest,
    @Param("id", competitionIdParam) id: string,
    @Body() input: NewCompetitionGame,
    @Query() query: GameMutationView,
  ) {
    const viewer = competitionViewer(request);
    const { body } = await this.competitions.createGame(viewer, id, input);
    if (query.view === "scoreboard") {
      return this.competitions.scoreboard(viewer, id, body.id);
    }
    return body;
  }

  @Post(":id/games/:gameId/rematch")
  async rematch(
    @Req() request: ApplicationSessionRequest,
    @Param("id", competitionIdParam) id: string,
    @Param("gameId", gameIdParam) gameId: string,
    @Body() input: StartRematch,
  ) {
    const viewer = competitionViewer(request);
    const { body } = await this.competitions.rematch(viewer, id, gameId, input);
    return this.competitions.visibleMutationResult(id, body.id, viewer, body);
  }

  @Post(":id/games/:gameId/points")
  @HttpCode(200)
  async awardPoint(
    @Req() request: ApplicationSessionRequest,
    @Param("id", competitionIdParam) id: string,
    @Param("gameId", gameIdParam) gameId: string,
    @Body() input: AwardPoint,
    @Query() query: GameMutationView,
  ) {
    const viewer = competitionViewer(request);
    await this.competitions.requireVisibleGame(id, gameId, viewer);
    const { body } = await this.competitions.awardPoint(
      viewer.playerId,
      id,
      gameId,
      input,
    );
    return this.mutationResponse(viewer, id, gameId, body, query.view);
  }

  @Post(":id/games/:gameId/scorer")
  @HttpCode(200)
  async takeOverScoring(
    @Req() request: ApplicationSessionRequest,
    @Param("id", competitionIdParam) id: string,
    @Param("gameId", gameIdParam) gameId: string,
    @Body() input: ScoringVersion,
    @Query() query: GameMutationView,
  ) {
    const viewer = competitionViewer(request);
    const { body } = await this.competitions.takeOverScoring(
      viewer,
      id,
      gameId,
      input?.modeVersion,
    );
    return this.mutationResponse(viewer, id, gameId, body, query.view);
  }

  @Post(":id/games/:gameId/scoring-mode")
  @HttpCode(200)
  async changeScoringMode(
    @Req() request: ApplicationSessionRequest,
    @Param("id", competitionIdParam) id: string,
    @Param("gameId", gameIdParam) gameId: string,
    @Body() input: UpdateScoringMode,
    @Query() query: GameMutationView,
  ) {
    const viewer = competitionViewer(request);
    await this.competitions.requireVisibleGame(id, gameId, viewer);
    const { body } = await this.competitions.changeScoringMode({
      ...input,
      competitionId: id,
      gameId,
      actorId: viewer.playerId,
      actionId: input.actionId.toLowerCase(),
    });
    return this.mutationResponse(viewer, id, gameId, body, query.view);
  }

  @Post(":id/games/:gameId/dismiss")
  @HttpCode(200)
  async dismissGame(
    @Req() request: ApplicationSessionRequest,
    @Param("id", competitionIdParam) id: string,
    @Param("gameId", gameIdParam) gameId: string,
    @Body() input: DismissGame,
    @Query() query: GameMutationView,
  ) {
    const viewer = competitionViewer(request);
    await this.competitions.requireVisibleGame(id, gameId, viewer);
    const { body } = await this.competitions.dismissGame(
      viewer.playerId,
      id,
      gameId,
      input.expectedHistoryVersion,
    );
    return this.mutationResponse(viewer, id, gameId, body, query.view);
  }

  @Post(":id/games/:gameId/undo")
  @HttpCode(200)
  async undo(
    @Req() request: ApplicationSessionRequest,
    @Param("id", competitionIdParam) id: string,
    @Param("gameId", gameIdParam) gameId: string,
    @Body() input: CorrectGame,
    @Query() query: GameMutationView,
  ) {
    const viewer = competitionViewer(request);
    await this.competitions.requireVisibleGame(id, gameId, viewer);
    const { body } = await this.competitions.correct(
      viewer.playerId,
      id,
      gameId,
      "undo",
      input,
    );
    return this.mutationResponse(viewer, id, gameId, body, query.view);
  }

  @Post(":id/games/:gameId/redo")
  @HttpCode(200)
  async redo(
    @Req() request: ApplicationSessionRequest,
    @Param("id", competitionIdParam) id: string,
    @Param("gameId", gameIdParam) gameId: string,
    @Body() input: CorrectGame,
    @Query() query: GameMutationView,
  ) {
    const viewer = competitionViewer(request);
    await this.competitions.requireVisibleGame(id, gameId, viewer);
    const { body } = await this.competitions.correct(
      viewer.playerId,
      id,
      gameId,
      "redo",
      input,
    );
    return this.mutationResponse(viewer, id, gameId, body, query.view);
  }

  @Post(":id/games/:gameId/abandon")
  @HttpCode(200)
  async abandon(
    @Req() request: ApplicationSessionRequest,
    @Param("id", competitionIdParam) id: string,
    @Param("gameId", gameIdParam) gameId: string,
    @Query() query: GameMutationView,
  ) {
    const viewer = competitionViewer(request);
    const { body } = await this.competitions.abandon(viewer, id, gameId);
    return this.mutationResponse(viewer, id, gameId, body, query.view);
  }

  @Post(":id/end")
  @HttpCode(200)
  async end(
    @Req() request: ApplicationSessionRequest,
    @Param("id", competitionIdParam) id: string,
  ) {
    const viewer = competitionViewer(request);
    return (await this.competitions.end(viewer, id)).body;
  }
}
