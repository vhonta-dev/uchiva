import type { ServerResponse } from "node:http";
import {
  Body,
  Controller,
  Get,
  Headers,
  Inject,
  Param,
  Post,
  Res,
  StreamableFile,
} from "@nestjs/common";
import type { PlayerRow } from "../../infrastructure/database/schema.ts";
import { VerifiedPlayer } from "../../sessions/http/application-session.guard.ts";
import { AvatarsService } from "../avatars.service.ts";

@Controller()
export class AvatarsController {
  constructor(
    @Inject(AvatarsService) private readonly avatars: AvatarsService,
  ) {}

  @Post("me/avatar")
  uploadAvatar(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Body() body: unknown,
  ) {
    return this.avatars.uploadAvatar(player, body);
  }

  @Post("me/avatar/remove")
  removeAvatar(@VerifiedPlayer() player: PlayerRow | undefined) {
    return this.avatars.removeAvatar(player);
  }

  @Get("players/:id/avatar/:version")
  async readAvatar(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Param("id") id: string,
    @Param("version") version: string,
    @Headers("if-none-match") ifNoneMatch: string | undefined,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const result = await this.avatars.readAvatar(
      player,
      id,
      version,
      ifNoneMatch,
    );
    response.setHeader("Cache-Control", "private, max-age=31536000, immutable");
    response.setHeader("ETag", result.etag);
    if (result.notModified) {
      response.statusCode = 304;
      return;
    }
    return new StreamableFile(result.bytes, {
      type: "image/webp",
    });
  }
}
