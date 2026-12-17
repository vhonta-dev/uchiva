import { Module } from "@nestjs/common";
import { DatabaseModule } from "../infrastructure/database/database.module.ts";
import { AccountDeletionService } from "./account-deletion.service.ts";
import { AccountDeletionController } from "./http/account-deletion.controller.ts";
import { AccountDeletionDao } from "./persistence/account-deletion.dao.ts";

@Module({
  imports: [DatabaseModule],
  controllers: [AccountDeletionController],
  providers: [AccountDeletionService, AccountDeletionDao],
})
export class AccountDeletionModule {}
