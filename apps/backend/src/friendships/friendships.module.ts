import { Module } from "@nestjs/common";
import { DatabaseModule } from "../infrastructure/database/database.module.ts";
import { PlayersModule } from "../players/players.module.ts";
import { FriendshipsService } from "./friendships.service.ts";
import { FriendshipsController } from "./http/friendships.controller.ts";
import { LegacyPlayersController } from "./http/legacy-players.controller.ts";
import { FriendshipsDao } from "./persistence/friendships.dao.ts";

@Module({
  imports: [DatabaseModule, PlayersModule],
  controllers: [FriendshipsController, LegacyPlayersController],
  providers: [FriendshipsDao, FriendshipsService],
})
export class FriendshipsModule {}
