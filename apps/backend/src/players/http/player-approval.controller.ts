import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
} from "@nestjs/common";
import {
  type ApplicationSessionRequest,
  applicationPrincipal,
} from "../../sessions/http/application-session.guard.ts";
import { PlayerApprovalService } from "../player-approval.service.ts";

@Controller("admin/players")
export class PlayerApprovalController {
  constructor(
    @Inject(PlayerApprovalService)
    private readonly approvals: PlayerApprovalService,
  ) {}

  @Get()
  list(@Req() request: ApplicationSessionRequest) {
    return this.approvals.list(request[applicationPrincipal]);
  }

  @Post(":playerId/approval")
  @HttpCode(200)
  decide(
    @Req() request: ApplicationSessionRequest,
    @Param("playerId") playerId: string,
    @Body("status") status: unknown,
  ) {
    return this.approvals.decide(
      request[applicationPrincipal],
      playerId,
      status,
    );
  }

  @Post(":playerId/link")
  @HttpCode(200)
  recover(
    @Req() request: ApplicationSessionRequest,
    @Param("playerId") playerId: string,
    @Body("uid") uid: unknown,
    @Body("verifiedOwnership") verifiedOwnership: unknown,
  ) {
    return this.approvals.recover(
      request[applicationPrincipal],
      playerId,
      uid,
      verifiedOwnership,
    );
  }
}
