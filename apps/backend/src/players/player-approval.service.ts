import { Inject, Injectable } from "@nestjs/common";
import { apiError } from "../api-errors.ts";
import { FirebaseIdentityService } from "../infrastructure/firebase/firebase-identity.ts";
import {
  type ApprovalAccount,
  PlayerIdentityDao,
} from "./persistence/player-identity.dao.ts";

import {
  type ApplicationPrincipal,
  requireUchivaOwner,
} from "./uchiva-owner.ts";

function approvalView(player: ApprovalAccount) {
  return {
    id: player.id,
    email: player.email,
    displayName: player.display_name,
    approvalStatus: player.approval_status,
    linked: player.firebase_uid !== null,
    createdAt: player.created_at,
  };
}

@Injectable()
export class PlayerApprovalService {
  constructor(
    @Inject(PlayerIdentityDao) private readonly identities: PlayerIdentityDao,
    @Inject(FirebaseIdentityService)
    private readonly firebase: FirebaseIdentityService,
  ) {}

  async list(principal: ApplicationPrincipal | undefined) {
    requireUchivaOwner(principal);
    return {
      players: (await this.identities.listApprovals()).map(approvalView),
    };
  }

  async decide(
    principal: ApplicationPrincipal | undefined,
    playerId: string,
    status: unknown,
  ) {
    const owner = requireUchivaOwner(principal);
    if (
      status !== "approved" &&
      status !== "rejected" &&
      status !== "suspended"
    ) {
      throw apiError(400, "INVALID_INPUT", "Choose an approval decision.", {
        messageKey: "input.approval_decision_required",
      });
    }
    return {
      player: approvalView(
        await this.identities.decide(owner, playerId, status),
      ),
    };
  }

  async recover(
    principal: ApplicationPrincipal | undefined,
    playerId: string,
    uid: unknown,
    verifiedOwnership: unknown,
  ) {
    const owner = requireUchivaOwner(principal);
    if (
      typeof uid !== "string" ||
      !uid ||
      uid.length > 128 ||
      verifiedOwnership !== true
    ) {
      throw apiError(
        400,
        "INVALID_INPUT",
        "Verify ownership of the original account before linking.",
        { messageKey: "input.verify_ownership_required" },
      );
    }
    const account = await this.firebase.lookup(uid).catch(() => {
      throw apiError(
        503,
        "IDENTITY_UNAVAILABLE",
        "Sign-in is temporarily unavailable.",
      );
    });
    if (
      !account ||
      account.localId !== uid ||
      account.disabled ||
      !account.emailVerified
    ) {
      throw apiError(
        409,
        "IDENTITY_LINK_REQUIRED",
        "The requested Firebase identity cannot be verified.",
        { messageKey: "identity.unverifiable" },
      );
    }
    return {
      player: approvalView(
        await this.identities.linkRecoveredProfile(owner, playerId, uid),
      ),
    };
  }
}
