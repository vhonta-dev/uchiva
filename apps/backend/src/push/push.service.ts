import { Inject, Injectable, Logger } from "@nestjs/common";
import { apiError } from "../api-errors.ts";
import { PushClient, type PushMessage } from "../infrastructure/push.client.ts";
import { pushEndpointAllowed } from "../infrastructure/web-push.ts";
import { PushDao, type PushTarget } from "./persistence/push.dao.ts";

@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(
    @Inject(PushDao) private readonly dao: PushDao,
    @Inject(PushClient) private readonly client: PushClient,
  ) {}

  publicKey() {
    const publicKey = this.client.publicKey();
    if (!publicKey) {
      throw apiError(
        503,
        "PUSH_UNAVAILABLE",
        "Switch-hands alerts are not configured.",
      );
    }
    return { publicKey };
  }

  subscribe(playerId: string, target: PushTarget) {
    if (!pushEndpointAllowed(target.endpoint))
      throw apiError(
        400,
        "INVALID_INPUT",
        "Choose a supported push provider.",
        {
          messageKey: "input.push_provider_unsupported",
        },
      );
    return this.dao.save(playerId, target);
  }

  unsubscribe(playerId: string, endpoint: string) {
    return this.dao.remove(playerId, endpoint);
  }

  // Alerts are best effort. Callers do not await them, so a slow or failing
  // push service never delays or fails the saved change.
  notify(playerId: string, message: PushMessage) {
    void this.deliver(playerId, message).catch(() => {
      this.logger.warn("Push delivery failed.");
    });
  }

  private async deliver(playerId: string, message: PushMessage) {
    const subscriptions = await this.dao.forPlayer(playerId);
    if (subscriptions.length === 0) return;
    const results = await this.client.send(subscriptions, message);
    const delivered = results
      .filter(({ status }) => status >= 200 && status < 300)
      .map(({ endpoint }) => endpoint);
    const expired = results
      .filter(({ status }) => status === 404 || status === 410)
      .map(({ endpoint }) => endpoint);
    if (delivered.length || expired.length) {
      await this.dao.recordDelivery(delivered, expired);
    }
  }
}
