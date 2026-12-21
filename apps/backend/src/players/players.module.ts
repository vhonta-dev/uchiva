import { Module } from "@nestjs/common";
import { AvatarStorageModule } from "../infrastructure/avatars/avatar-storage.module.ts";
import { DatabaseModule } from "../infrastructure/database/database.module.ts";
import { FirebaseModule } from "../infrastructure/firebase/firebase.module.ts";
import { AvatarsService } from "./avatars.service.ts";
import { AvatarsController } from "./http/avatars.controller.ts";
import { PlayerApprovalController } from "./http/player-approval.controller.ts";
import { PlayersController } from "./http/players.controller.ts";
import { PlayerIdentityDao } from "./persistence/player-identity.dao.ts";
import { PlayersDao } from "./persistence/players.dao.ts";
import { PlayerApprovalService } from "./player-approval.service.ts";
import { PlayersService } from "./players.service.ts";

@Module({
  imports: [DatabaseModule, FirebaseModule, AvatarStorageModule],
  controllers: [PlayersController, AvatarsController, PlayerApprovalController],
  providers: [
    PlayersDao,
    PlayersService,
    AvatarsService,
    PlayerIdentityDao,
    PlayerApprovalService,
  ],
  exports: [PlayersService, PlayerIdentityDao],
})
export class PlayersModule {}
