import { Inject, Injectable } from "@nestjs/common";
import { apiError } from "../api-errors.ts";
import { FirebaseIdentityService } from "../infrastructure/firebase/firebase-identity.ts";
import type { ApplicationSessionsService } from "../sessions/application-sessions.service.ts";
import {
  type ApprovalAccount,
  PlayerIdentityDao,
} from "./persistence/player-identity.dao.ts";

type Principal = Awaited<ReturnType<ApplicationSessionsService["authorize"]>>;

function approvalView(player: ApprovalAccount) {
  return {
    id: player.id,
    email: player.email,
    displayName: player.display_name,
    approvalStatus: player.approval_status,
    linked: player.firebase_uid !== null,
  };
}

@Injectable()
export class PlayerApprovalService {
  constructor(
    @Inject(PlayerIdentityDao) private readonly identities: PlayerIdentityDao,
    @Inject(FirebaseIdentityService)
    private readonly firebase: FirebaseIdentityService,
  ) {}

  private owner(principal: Principal | undefined) {
    const uid = process.env.UCHIVA_OWNER_FIREBASE_UID;
    if (!uid || principal?.firebaseUid !== uid) {
      throw apiError(403, "ADMIN_REQUIRED", "Owner approval is required.");
    }
    return { playerId: principal.playerId, firebaseUid: uid };
  }

  async list(principal: Principal | undefined) {
    this.owner(principal);
    return {
      players: (await this.identities.listApprovals()).map(approvalView),
    };
  }

  async decide(
    principal: Principal | undefined,
    playerId: string,
    status: unknown,
  ) {
    const owner = this.owner(principal);
    if (
      status !== "approved" &&
      status !== "rejected" &&
      status !== "suspended"
    ) {
      throw apiError(400, "INVALID_INPUT", "Choose an approval decision.");
    }
    return {
      player: approvalView(
        await this.identities.decide(owner, playerId, status),
      ),
    };
  }

  async recover(
    principal: Principal | undefined,
    playerId: string,
    uid: unknown,
    verifiedOwnership: unknown,
  ) {
    const owner = this.owner(principal);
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
      );
    }
    return {
      player: approvalView(
        await this.identities.linkRecoveredProfile(owner, playerId, uid),
      ),
    };
  }
}
