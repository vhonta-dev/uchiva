import { Controller, Get, Inject } from "@nestjs/common";
import type { PlayerRow } from "../../infrastructure/database/schema.ts";
import { VerifiedPlayer } from "../../sessions/http/application-session.guard.ts";
import { FriendshipsService } from "../friendships.service.ts";

@Controller("players")
export class LegacyPlayersController {
  constructor(
    @Inject(FriendshipsService)
    private readonly friendships: FriendshipsService,
  ) {}

  @Get()
  list(@VerifiedPlayer() player: PlayerRow | undefined) {
    return this.friendships.legacyPlayers(player);
  }
}
