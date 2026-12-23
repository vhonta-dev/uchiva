import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
} from "@nestjs/common";
import type { PlayerRow } from "../../infrastructure/database/schema.ts";
import { VerifiedPlayer } from "../../sessions/http/application-session.guard.ts";
import { FriendshipsService } from "../friendships.service.ts";

const playerUuid = new ParseUUIDPipe({ version: "4" });

@Controller("me/friendships")
export class FriendshipsController {
  constructor(
    @Inject(FriendshipsService)
    private readonly friendships: FriendshipsService,
  ) {}

  @Get()
  list(@VerifiedPlayer() player: PlayerRow | undefined) {
    return this.friendships.list(player);
  }

  @Post(":playerId/request")
  @HttpCode(200)
  send(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("playerId", playerUuid) playerId: string,
  ) {
    return this.friendships.send(player, playerId);
  }

  @Post(":playerId/accept")
  @HttpCode(200)
  accept(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("playerId", playerUuid) playerId: string,
  ) {
    return this.friendships.accept(player, playerId);
  }
}
