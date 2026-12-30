import type { ServerResponse } from "node:http";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Res,
} from "@nestjs/common";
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
        { messageKey: "input.display_name_required" },
      );
    }
    const update: ProfileUpdate = await apiValidation.transform(body, {
      type: "body",
      metatype: ProfileUpdate,
    });
    return this.players.updateProfile(player, update);
  }

  @Post("players/search")
  @HttpCode(200)
  async search(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const raw =
      body &&
      typeof body === "object" &&
      Object.keys(body).length === 1 &&
      "query" in body
        ? body.query
        : undefined;
    const query = typeof raw === "string" ? raw.trim().normalize("NFC") : "";
    if (
      !query ||
      Array.from(query).length > 160 ||
      /\p{Cc}/u.test(String(raw))
    ) {
      throw apiError(
        400,
        "INVALID_INPUT",
        "Enter a player name up to 160 characters.",
        {
          messageKey: "input.player_search_max_length",
          params: { maxLength: 160 },
        },
      );
    }
    const result = await this.players.search(player, query);
    if (!result) {
      response.setHeader("Retry-After", "60");
      throw apiError(
        429,
        "PLAYER_SEARCH_THROTTLED",
        "Too many searches. Try again in a minute.",
      );
    }
    return result;
  }
}
