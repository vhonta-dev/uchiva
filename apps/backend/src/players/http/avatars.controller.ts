import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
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
  ) {
    return new StreamableFile(
      await this.avatars.readAvatar(player, id, version),
      {
        type: "image/webp",
      },
    );
  }
}
