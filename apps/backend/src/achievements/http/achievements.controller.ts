import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from "@nestjs/common";
import type { PlayerRow } from "../../infrastructure/database/schema.ts";
import { VerifiedPlayer } from "../../sessions/http/application-session.guard.ts";
import { AchievementsService } from "../achievements.service.ts";

// biome-ignore lint/style/useImportType: Nest needs the DTOs at runtime for validation metadata.
import { AchievementsQueryDto } from "./achievements-query.dto.ts";

@Controller()
export class AchievementsController {
  constructor(
    @Inject(AchievementsService)
    private readonly achievements: AchievementsService,
  ) {}

  @Get("achievements")
  selfAchievements(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Query() query: AchievementsQueryDto,
  ) {
    return this.achievements.selfAchievements(
      player,
      query.sport ?? "table_tennis",
    );
  }

  @Get("players/:playerId/achievements")
  friendAchievements(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("playerId", new ParseUUIDPipe({ version: "4" })) playerId: string,
    @Query() query: AchievementsQueryDto,
  ) {
    return this.achievements.friendAchievements(
      player,
      playerId,
      query.sport ?? "table_tennis",
    );
  }

  @Get("achievements/unacknowledged")
  unacknowledgedUnlocks(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Query() query: AchievementsQueryDto,
  ) {
    return this.achievements.unacknowledgedUnlocks(
      player,
      query.sport ?? "table_tennis",
    );
  }

  @Post("achievements/unlocks/:unlockId/acknowledge")
  @HttpCode(200)
  acknowledgeUnlock(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("unlockId", new ParseUUIDPipe({ version: "4" })) unlockId: string,
  ) {
    return this.achievements.acknowledgeUnlock(player, unlockId);
  }
}
