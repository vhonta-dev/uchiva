import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Post,
} from "@nestjs/common";
import type { PlayerRow } from "../../infrastructure/database/schema.ts";
import { PlayersService } from "../../players/players.service.ts";
import { VerifiedPlayer } from "../../sessions/http/application-session.guard.ts";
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
  async publicKey(@VerifiedPlayer() player: PlayerRow | undefined) {
    await this.players.resolvePlayer(player);
    return this.push.publicKey();
  }

  @Post("subscriptions")
  @HttpCode(204)
  async subscribe(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Body() input: NewPushSubscription,
  ) {
    const actor = await this.players.resolvePlayer(player);
    await this.push.subscribe(actor.id, {
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
    });
  }

  @Delete("subscriptions")
  @HttpCode(204)
  async unsubscribe(
    @VerifiedPlayer() player: PlayerRow | undefined,
    @Body() input: PushEndpoint,
  ) {
    const actor = await this.players.resolvePlayer(player);
    await this.push.unsubscribe(actor.id, input.endpoint);
  }
}
