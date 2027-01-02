import { Module } from "@nestjs/common";
import { AchievementsModule } from "../achievements/achievements.module.ts";
import { DatabaseModule } from "../infrastructure/database/database.module.ts";
import { PlayersModule } from "../players/players.module.ts";
import { PushModule } from "../push/push.module.ts";
import { SessionsModule } from "../sessions/sessions.module.ts";
import { CompetitionEventsService } from "./competition-events.service.ts";
import { CompetitionsService } from "./competitions.service.ts";
import { GameInvitationsService } from "./game-invitations.service.ts";
import { CompetitionsController } from "./http/competitions.controller.ts";
import { GameInvitationsController } from "./http/game-invitations.controller.ts";
import { CompetitionsDao } from "./persistence/competitions.dao.ts";
import { GameInvitationsDao } from "./persistence/game-invitations.dao.ts";

@Module({
  imports: [
    DatabaseModule,
    PlayersModule,
    PushModule,
    SessionsModule,
    AchievementsModule,
  ],
  controllers: [CompetitionsController, GameInvitationsController],
  providers: [
    CompetitionEventsService,
    CompetitionsDao,
    CompetitionsService,
    GameInvitationsDao,
    GameInvitationsService,
  ],
})
export class CompetitionsModule {}
