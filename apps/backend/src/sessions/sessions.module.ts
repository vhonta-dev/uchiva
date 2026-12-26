import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { DatabaseModule } from "../infrastructure/database/database.module.ts";
import { FirebaseModule } from "../infrastructure/firebase/firebase.module.ts";
import { PlayersModule } from "../players/players.module.ts";
import { ApplicationSessionsService } from "./application-sessions.service.ts";
import { ApplicationSessionGuard } from "./http/application-session.guard.ts";
import { SessionsController } from "./http/sessions.controller.ts";
import { SessionsDao } from "./persistence/sessions.dao.ts";
import { RefreshSessionsService } from "./refresh-sessions.service.ts";
import { SessionBootstrapService } from "./session-bootstrap.service.ts";

@Module({
  imports: [DatabaseModule, FirebaseModule, PlayersModule],
  controllers: [SessionsController],
  providers: [
    SessionsDao,
    SessionBootstrapService,
    ApplicationSessionsService,
    RefreshSessionsService,
    { provide: APP_GUARD, useClass: ApplicationSessionGuard },
  ],
  exports: [ApplicationSessionsService, SessionBootstrapService],
})
export class SessionsModule {}
