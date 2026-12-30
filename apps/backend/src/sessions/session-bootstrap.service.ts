import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { apiError } from "../api-errors.ts";
import type { FirebaseIdentity } from "../infrastructure/firebase/firebase-identity.ts";
import {
  type IdentityPlayer,
  PlayerIdentityDao,
} from "../players/persistence/player-identity.dao.ts";
import { privatePlayer } from "../players/player.view.ts";
import { accountPendingDeletion } from "../players/players.service.ts";
import { SessionsDao } from "./persistence/sessions.dao.ts";
import { nowSeconds } from "./session-clock.ts";
import { credentialDigest, newCredential } from "./session-credential.ts";

const sessionLifetime = 7 * 24 * 60 * 60;
const registrationLifetime = 10 * 60;

function registrationRequired() {
  return apiError(
    401,
    "REGISTRATION_GRANT_REQUIRED",
    "Sign in again to register.",
  );
}

@Injectable()
export class SessionBootstrapService {
  constructor(
    @Inject(SessionsDao) private readonly sessions: SessionsDao,
    @Inject(PlayerIdentityDao) private readonly identities: PlayerIdentityDao,
  ) {}

  async bootstrapFirebase(identity: FirebaseIdentity) {
    const player = await this.identities.resolve(identity);
    if (player?.approval_status === "approved") {
      return this.startSession(privatePlayer(player));
    }
    const registrationToken = newCredential();
    const now = nowSeconds();
    const grant = {
      ...identity,
      expiresAt: now + registrationLifetime,
      registrationToken,
    };
    if (
      !(await this.sessions.createRegistrationGrant(
        credentialDigest(registrationToken),
        identity.email,
        now,
        grant.expiresAt,
        identity.uid,
      ))
    )
      throw accountPendingDeletion();
    return this.approvalResponse(grant, player);
  }

  async firebaseRegistration(token: string | undefined, displayName?: string) {
    const grant = await this.firebaseGrant(token);
    let player = await this.identities.find(grant.uid);
    if (player?.deletion_pending) throw accountPendingDeletion();
    if (!player) {
      const name = displayName?.trim();
      if (!name)
        throw apiError(400, "INVALID_INPUT", "Enter a display name.", {
          messageKey: "input.display_name_required",
        });
      player = await this.identities.requestProfile(
        grant,
        name,
        credentialDigest(grant.registrationToken),
        nowSeconds(),
      );
      if (!player) throw registrationRequired();
    }
    if (player.approval_status !== "approved") {
      return this.approvalResponse(grant, player);
    }
    const { record, refreshToken } = this.newSession(player.id);
    if (
      !(await this.sessions.completeRegistration(
        credentialDigest(grant.registrationToken),
        record,
      ))
    ) {
      throw registrationRequired();
    }
    return {
      kind: "session" as const,
      player: privatePlayer(player),
      session: record.id,
      refreshToken,
      expiresAt: record.expiresAt,
    };
  }

  async firebaseRegistrationProfile(token: string | undefined) {
    const grant = await this.firebaseGrant(token);
    const player = await this.identities.find(grant.uid);
    if (player?.deletion_pending) throw accountPendingDeletion();
    return this.approvalResponse(grant, player);
  }

  private async firebaseGrant(token: string | undefined) {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token))
      throw registrationRequired();
    const grant = await this.sessions.findRegistrationIdentity(
      credentialDigest(token),
      nowSeconds(),
    );
    if (!grant) throw registrationRequired();
    return { ...grant, registrationToken: token };
  }

  private approvalResponse(
    grant: { email: string; expiresAt: number; registrationToken: string },
    player?: IdentityPlayer,
  ) {
    if (!player)
      return {
        kind: "registration" as const,
        email: grant.email,
        registrationToken: grant.registrationToken,
        expiresAt: grant.expiresAt,
      };
    return {
      kind: "approval" as const,
      approvalStatus: player.approval_status,
      player: privatePlayer(player),
      registrationToken: grant.registrationToken,
      expiresAt: grant.expiresAt,
    };
  }

  private async startSession(player: ReturnType<typeof privatePlayer>) {
    const { record, refreshToken } = this.newSession(player.id);
    if (!(await this.sessions.create(record))) throw accountPendingDeletion();
    return {
      kind: "session" as const,
      player,
      session: record.id,
      refreshToken,
      expiresAt: record.expiresAt,
    };
  }

  private newSession(playerId: string) {
    const refreshToken = newCredential();
    const issuedAt = nowSeconds();
    return {
      refreshToken,
      record: {
        id: randomUUID(),
        playerId,
        refreshDigest: credentialDigest(refreshToken),
        issuedAt,
        expiresAt: issuedAt + sessionLifetime,
      },
    };
  }
}
