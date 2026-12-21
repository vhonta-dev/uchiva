import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
} from "@nestjs/common";
import { PlayersService } from "../../players/players.service.ts";
import { VerifiedIdentity } from "../../sessions/http/application-session.guard.ts";
import { GameInvitationsService } from "../game-invitations.service.ts";

@Controller("game-invitations")
export class GameInvitationsController {
  constructor(
    @Inject(PlayersService) private readonly players: PlayersService,
    @Inject(GameInvitationsService)
    private readonly invitations: GameInvitationsService,
  ) {}

  @Get()
  async list(@VerifiedIdentity() identity: string | undefined) {
    const actor = await this.players.require(identity);
    return this.invitations.list(actor.id);
  }

  @Post(":id/acknowledge")
  @HttpCode(200)
  async acknowledge(
    @VerifiedIdentity() identity: string | undefined,
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string,
  ) {
    const actor = await this.players.require(identity);
    await this.invitations.acknowledge(actor.id, id);
    return { acknowledged: true };
  }
}
