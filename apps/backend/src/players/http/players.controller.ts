import { Body, Controller, Get, HttpCode, Inject, Post } from "@nestjs/common";
import { apiError, apiValidation } from "../../api-errors.ts";
import type { PlayerRow } from "../../infrastructure/database/schema.ts";
import { VerifiedPlayer } from "../../sessions/http/application-session.guard.ts";
import { PlayersService } from "../players.service.ts";
import { ProfileUpdate } from "./profile-update.dto.ts";

@Controller()
export class PlayersController {
  constructor(
    @Inject(PlayersService) private readonly players: PlayersService,
  ) {}

  @Get("me")
  me(@VerifiedPlayer() player: PlayerRow | undefined) {
    return this.players.me(player);
  }

  @Post("me/profile")
  @HttpCode(200)
  async updateProfile(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Body() body: unknown,
  ) {
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).some((key) => key !== "displayName")
    ) {
      throw apiError(
        400,
        "INVALID_INPUT",
        "Provide a display name for your profile.",
      );
    }
    const update: ProfileUpdate = await apiValidation.transform(body, {
      type: "body",
      metatype: ProfileUpdate,
    });
    return this.players.updateProfile(player, update);
  }

  @Get("players")
  list(@VerifiedPlayer() player: PlayerRow | undefined) {
    return this.players.list(player);
  }
}
