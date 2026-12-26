import { Module } from "@nestjs/common";
import { DatabaseModule } from "../infrastructure/database/database.module.ts";
import { EntitlementsService } from "./entitlements.service.ts";
import { EntitlementsController } from "./http/entitlements.controller.ts";
import { EntitlementsDao } from "./persistence/entitlements.dao.ts";

@Module({
  imports: [DatabaseModule],
  controllers: [EntitlementsController],
  providers: [EntitlementsDao, EntitlementsService],
  exports: [EntitlementsService],
})
export class EntitlementsModule {}
