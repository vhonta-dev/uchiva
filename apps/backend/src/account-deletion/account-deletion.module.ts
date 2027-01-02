import { Module } from "@nestjs/common";
import { AchievementsModule } from "../achievements/achievements.module.ts";
import { AvatarStorageModule } from "../infrastructure/avatars/avatar-storage.module.ts";
import { DatabaseModule } from "../infrastructure/database/database.module.ts";
import { FirebaseModule } from "../infrastructure/firebase/firebase.module.ts";
import { PlayersModule } from "../players/players.module.ts";
import { AccountDeletionService } from "./account-deletion.service.ts";
import { AccountDeletionController } from "./http/account-deletion.controller.ts";
import { AccountDeletionDao } from "./persistence/account-deletion.dao.ts";

@Module({
  imports: [
    DatabaseModule,
    FirebaseModule,
    PlayersModule,
    AvatarStorageModule,
    AchievementsModule,
  ],
  controllers: [AccountDeletionController],
  providers: [AccountDeletionService, AccountDeletionDao],
})
export class AccountDeletionModule {}
