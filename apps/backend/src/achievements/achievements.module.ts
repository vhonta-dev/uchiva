import { Module } from "@nestjs/common";
import { DatabaseModule } from "../infrastructure/database/database.module.ts";
import { PlayersModule } from "../players/players.module.ts";
import { SessionsModule } from "../sessions/sessions.module.ts";
import { AchievementRecalculationWorker } from "./achievement-recalculation.worker.ts";
import { AchievementsService } from "./achievements.service.ts";
import { AchievementsController } from "./http/achievements.controller.ts";
import { AchievementsDao } from "./persistence/achievements.dao.ts";

@Module({
  imports: [DatabaseModule, PlayersModule, SessionsModule],
  controllers: [AchievementsController],
  providers: [
    AchievementsDao,
    AchievementRecalculationWorker,
    AchievementsService,
  ],
  exports: [AchievementsDao, AchievementRecalculationWorker],
})
export class AchievementsModule {}
