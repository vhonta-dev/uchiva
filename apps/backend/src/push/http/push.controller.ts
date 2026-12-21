import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Post,
} from "@nestjs/common";
import { PlayersService } from "../../players/players.service.ts";
import { VerifiedIdentity } from "../../sessions/http/application-session.guard.ts";
import { PushService } from "../push.service.ts";

// biome-ignore lint/style/useImportType: Nest needs the DTOs at runtime for validation metadata.
import { NewPushSubscription, PushEndpoint } from "./push.dto.ts";

@Controller("push")
export class PushController {
  constructor(
    @Inject(PlayersService) private readonly players: PlayersService,
    @Inject(PushService) private readonly push: PushService,
  ) {}

  @Get("public-key")
  async publicKey(@VerifiedIdentity() identity: string | undefined) {
    await this.players.require(identity);
    return this.push.publicKey();
  }

  @Post("subscriptions")
  @HttpCode(204)
  async subscribe(
    @VerifiedIdentity() identity: string | undefined,
    @Body() input: NewPushSubscription,
  ) {
    const player = await this.players.require(identity);
    await this.push.subscribe(player.id, {
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
    });
  }

  @Delete("subscriptions")
  @HttpCode(204)
  async unsubscribe(
    @VerifiedIdentity() identity: string | undefined,
    @Body() input: PushEndpoint,
  ) {
    const player = await this.players.require(identity);
    await this.push.unsubscribe(player.id, input.endpoint);
  }
}
