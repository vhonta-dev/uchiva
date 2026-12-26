import { Inject, Injectable } from "@nestjs/common";
import { apiError } from "../api-errors.ts";
import { EntitlementsDao } from "./persistence/entitlements.dao.ts";

export const HEAD_TO_HEAD = "analytics.head_to_head";

@Injectable()
export class EntitlementsService {
  constructor(@Inject(EntitlementsDao) private readonly dao: EntitlementsDao) {}

  async requireCapability(playerId: string, capability: typeof HEAD_TO_HEAD) {
    if (!(await this.dao.grants(playerId, capability))) {
      throw apiError(
        403,
        "CAPABILITY_REQUIRED",
        "This feature is unavailable for your account.",
      );
    }
  }
}
