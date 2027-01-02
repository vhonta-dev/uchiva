import { Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { AccountDeletionModule } from "./account-deletion/account-deletion.module.ts";
import { AchievementsModule } from "./achievements/achievements.module.ts";
import { ApiBadRequestFilter } from "./api-errors.ts";
import { CompetitionsModule } from "./competitions/competitions.module.ts";
import { FriendshipsModule } from "./friendships/friendships.module.ts";
import { HealthModule } from "./health/health.module.ts";
import { PlayersModule } from "./players/players.module.ts";
import { PushModule } from "./push/push.module.ts";
import { SessionsModule } from "./sessions/sessions.module.ts";
import { StatsModule } from "./stats/stats.module.ts";

@Module({
  imports: [
    HealthModule,
    PlayersModule,
    FriendshipsModule,
    CompetitionsModule,
    SessionsModule,
    PushModule,
    StatsModule,
    AccountDeletionModule,
    AchievementsModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: ApiBadRequestFilter }],
})
export class AppModule {}
