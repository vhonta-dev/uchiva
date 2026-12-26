import { Module } from "@nestjs/common";
import { EntitlementsModule } from "../entitlements/entitlements.module.ts";
import { DatabaseModule } from "../infrastructure/database/database.module.ts";
import { PlayersModule } from "../players/players.module.ts";
import { StatsController } from "./http/stats.controller.ts";
import { StatsDao } from "./persistence/stats.dao.ts";
import { StatsService } from "./stats.service.ts";

@Module({
  imports: [DatabaseModule, PlayersModule, EntitlementsModule],
  controllers: [StatsController],
  providers: [StatsDao, StatsService],
})
export class StatsModule {}
