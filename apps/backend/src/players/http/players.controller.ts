import type { ServerResponse } from "node:http";
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Post,
  Res,
} from "@nestjs/common";
import { apiError, apiValidation } from "../../api-errors.ts";
import { identityHeader } from "../../identity.ts";
import { PlayersService } from "../players.service.ts";
import { ProfileUpdate } from "./profile-update.dto.ts";
// biome-ignore lint/style/useImportType: Nest needs the DTO at runtime for validation metadata.
import { Registration } from "./registration.dto.ts";

@Controller()
export class PlayersController {
  constructor(
    @Inject(PlayersService) private readonly players: PlayersService,
  ) {}

  @Get("me")
  me(@Headers(identityHeader) identity: string | undefined) {
    return this.players.me(identity);
  }

  @Post("me/profile")
  @HttpCode(200)
  async updateProfile(
    @Headers(identityHeader) identity: string | undefined,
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
    return this.players.updateProfile(identity, update);
  }

  @Post("players")
  async register(
    @Headers(identityHeader) identity: string | undefined,
    @Body() registration: Registration,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const { player, created } = await this.players.register(
      identity,
      registration,
    );
    response.statusCode = created ? 201 : 200;
    return { player };
  }

  @Get("players")
  list(@Headers(identityHeader) identity: string | undefined) {
    return this.players.list(identity);
  }
}
