import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
} from "@nestjs/common";
import { VerifiedIdentity } from "../../sessions/http/application-session.guard.ts";
import { FriendshipsService } from "../friendships.service.ts";

const playerUuid = new ParseUUIDPipe({ version: "4" });

@Controller("me/friendships")
export class FriendshipsController {
  constructor(
    @Inject(FriendshipsService)
    private readonly friendships: FriendshipsService,
  ) {}

  @Get()
  list(@VerifiedIdentity() identity: string | undefined) {
    return this.friendships.list(identity);
  }

  @Post(":playerId/request")
  @HttpCode(200)
  send(
    @VerifiedIdentity() identity: string | undefined,
    @Param("playerId", playerUuid) playerId: string,
  ) {
    return this.friendships.send(identity, playerId);
  }

  @Post(":playerId/accept")
  @HttpCode(200)
  accept(
    @VerifiedIdentity() identity: string | undefined,
    @Param("playerId", playerUuid) playerId: string,
  ) {
    return this.friendships.accept(identity, playerId);
  }
}
