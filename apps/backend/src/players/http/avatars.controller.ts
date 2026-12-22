import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  StreamableFile,
} from "@nestjs/common";
import { VerifiedIdentity } from "../../sessions/http/application-session.guard.ts";
import { AvatarsService } from "../avatars.service.ts";

@Controller()
export class AvatarsController {
  constructor(
    @Inject(AvatarsService) private readonly avatars: AvatarsService,
  ) {}

  @Post("me/avatar")
  uploadAvatar(
    @VerifiedIdentity() identity: string | undefined,
    @Body() body: unknown,
  ) {
    return this.avatars.uploadAvatar(identity, body);
  }

  @Post("me/avatar/remove")
  removeAvatar(@VerifiedIdentity() identity: string | undefined) {
    return this.avatars.removeAvatar(identity);
  }

  @Get("players/:id/avatar/:version")
  async readAvatar(
    @VerifiedIdentity() identity: string | undefined,
    @Param("id") id: string,
    @Param("version") version: string,
  ) {
    return new StreamableFile(
      await this.avatars.readAvatar(identity, id, version),
      {
        type: "image/webp",
      },
    );
  }
}
